using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class PokerAnalysis : Form {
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
            if (test) browser.NavigationCompleted += async (o,e) => {
                var ready = await browser.ExecuteScriptAsync(@"(() => {
                    document.querySelector('#ecran-demo').click();
                    return !!document.querySelector('#ecran-resultat .mot') && document.querySelector('#installer').hidden;
                })()");
                Environment.ExitCode = ready == "true" ? 0 : 1;
                Close();
            };
            browser.Navigate("https://localhost/index.html#ecran");
        } catch (Exception ex) {
            if (!test) MessageBox.Show(ex.Message, Text);
            Environment.ExitCode = 1;
            Close();
        }
    }
}
