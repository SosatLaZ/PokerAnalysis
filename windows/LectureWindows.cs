using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

public static class LectureWindows {
    static OcrEngine moteur;
    static Task<T> Attendre<T>(Windows.Foundation.IAsyncOperation<T> operation) {
        var t = new TaskCompletionSource<T>();
        operation.Completed = (op,etat) => {
            try { t.TrySetResult(op.GetResults()); }
            catch(Exception e) { t.TrySetException(e); }
        };
        return t.Task;
    }
    public static async Task<string> Lire(string png) {
        if (png.Length > 8000000) throw new InvalidDataException();
        if (moteur == null) moteur = OcrEngine.TryCreateFromUserProfileLanguages();
        if (moteur == null) throw new InvalidOperationException();
        using (var buffer = new InMemoryRandomAccessStream()) {
            using (var writer = new DataWriter(buffer)) {
                writer.WriteBytes(Convert.FromBase64String(png));
                await Attendre<uint>(writer.StoreAsync());
                writer.DetachStream();
            }
            buffer.Seek(0);
            var decoder = await Attendre<BitmapDecoder>(BitmapDecoder.CreateAsync(buffer));
            if (decoder.PixelWidth > 3200 || decoder.PixelHeight > 2400) throw new InvalidDataException();
            using (var bitmap = await Attendre<SoftwareBitmap>(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Ignore))) {
                var resultat = await Attendre<OcrResult>(moteur.RecognizeAsync(bitmap));
                var mots = new List<object>();
                foreach (var ligne in resultat.Lines) foreach (var mot in ligne.Words) {
                    var r = mot.BoundingRect;
                    mots.Add(new { t=mot.Text, x=Math.Round(r.X), y=Math.Round(r.Y), w=Math.Round(r.Width), h=Math.Round(r.Height) });
                }
                return new JavaScriptSerializer().Serialize(mots);
            }
        }
    }
}
