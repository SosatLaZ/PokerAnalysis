using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class PokerAnalysis : Form {
    Process python;
    readonly System.Threading.SemaphoreSlim file = new System.Threading.SemaphoreSlim(1,1);
    async System.Threading.Tasks.Task<string> Segments(string request) {
        if (request.Length > 250000) return "null";
        await file.WaitAsync();
        try {
            if (python == null || python.HasExited) {
                var dir = Path.Combine(Application.StartupPath, "python");
                python = Process.Start(new ProcessStartInfo(Path.Combine(dir,"python.exe"), "-I -u lecture.py") {
                    WorkingDirectory = dir, UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardInput = true, RedirectStandardOutput = true
                });
            }
            await python.StandardInput.WriteLineAsync(request);
            return await python.StandardOutput.ReadLineAsync() ?? "null";
        } catch { return "null"; }
        finally { file.Release(); }
    }
    readonly WebView2 view = new WebView2();
    readonly bool test;
    static readonly string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.Run(new PokerAnalysis(Array.IndexOf(args, "--test") >= 0));
    }
    PokerAnalysis(bool check) {
        test = check;
        Text = "Poker Analysis";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Size = new Size(1180, 850);
        MinimumSize = new Size(650, 540);
        StartPosition = FormStartPosition.CenterScreen;
        if (test) { ShowInTaskbar = false; Opacity = 0; Environment.ExitCode = 1; }
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        FormClosed += (o,e) => { if (python != null) python.StandardInput.Close(); };
        Shown += Start;
    }
    async void Start(object sender, EventArgs args) {
        try {
            var ollama = Path.Combine(local, "Programs", "Ollama", "ollama.exe");
            if (!test && File.Exists(ollama) && Process.GetProcessesByName("ollama").Length == 0)
                Process.Start(new ProcessStartInfo(ollama, "serve") { UseShellExecute = false, CreateNoWindow = true });
            var data = Path.Combine(local, "PokerAnalysis", "Profile");
            var env = await CoreWebView2Environment.CreateAsync(null, data);
            await view.EnsureCoreWebView2Async(env);
            var browser = view.CoreWebView2;
            browser.SetVirtualHostNameToFolderMapping("localhost", Path.Combine(Application.StartupPath,"app"),
                CoreWebView2HostResourceAccessKind.DenyCors);
            browser.NavigationStarting += (o,e) => { e.Cancel = !e.Uri.StartsWith("https://localhost/"); };
            browser.NewWindowRequested += (o,e) => {
                e.Handled = true;
                if (e.IsUserInitiated && e.Uri == "https://ollama.com/download") Process.Start(e.Uri);
            };
            await browser.AddScriptToExecuteOnDocumentCreatedAsync("window.pokerDesktop=true;");
            browser.WebMessageReceived += async (o,e) => {
                if (!e.Source.StartsWith("https://localhost/index.html", StringComparison.Ordinal)) return;
                var texte = e.WebMessageAsJson;
                if (texte.StartsWith("{\"ocr\":", StringComparison.Ordinal) && texte.Length < 8100000) {
                    var json = new System.Web.Script.Serialization.JavaScriptSerializer {MaxJsonLength=8100000};
                    var message = json.Deserialize<System.Collections.Generic.Dictionary<string,string>>(texte);
                    int identifiant;
                    if (!Int32.TryParse(message["id"],out identifiant)) return;
                    string mots = "null";
                    try {
                        mots = await System.Threading.Tasks.Task.Run(() => LectureWindows.Lire(message["ocr"]));
                    } catch { }
                    if (!IsDisposed && !view.IsDisposed)
                        browser.PostWebMessageAsJson("{\"ocrId\":"+identifiant+",\"mots\":"+mots+"}");
                    return;
                }
                if (e.WebMessageAsJson.StartsWith("{\"masks\":", StringComparison.Ordinal)) {
                    var result = await Segments(e.WebMessageAsJson);
                    if (!IsDisposed && !view.IsDisposed) browser.PostWebMessageAsJson("{\"segmentation\":" + result + "}");
                    return;
                }
                if (e.WebMessageAsJson == "\"basculer-epingle\"") TopMost = !TopMost;
                else if (e.WebMessageAsJson != "\"etat-epingle\"") return;
                browser.PostWebMessageAsJson(TopMost ? "{\"epingle\":true}" : "{\"epingle\":false}");
            };
            if (test) browser.NavigationCompleted += async (o,e) => {
                var ready = await browser.ExecuteScriptAsync(@"(() => {
                    document.querySelector('#ecran-demo').click();
                    return !!document.querySelector('#ecran-resultat .mot') && document.querySelector('#installer').hidden;
                })()");
                var controle = await Segments("{\"masks\":[[\"1110111\",\"1110111\",\"1110111\",\"1110111\",\"1110111\",\"1110111\",\"1110111\"]]}");
                if (ready == "true" && controle.Contains("\"count\": 2") && await TestEpingle(true) && await TestEpingle(false))
                    Environment.ExitCode = 0;
                Close();
            };
            browser.Navigate("https://localhost/index.html#ecran");
        } catch (Exception ex) {
            if (!test) MessageBox.Show(ex.Message, Text);
            Environment.ExitCode = 1;
            Close();
        }
    }

    async System.Threading.Tasks.Task<bool> TestEpingle(bool attendu) {
        await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('#epingler').click()");
        for (int i = 0; i < 40; i++) {
            await System.Threading.Tasks.Task.Delay(50);
            var actif = await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#epingler').getAttribute('aria-pressed') === 'true'");
            if (TopMost == attendu && actif == (attendu ? "true" : "false")) return true;
        }
        return false;
    }
}
