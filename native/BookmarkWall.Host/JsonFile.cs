using System;
using System.IO;
using System.Text;
using Newtonsoft.Json;

namespace BookmarkWall.Host
{
    internal static class JsonFile
    {
        public static readonly JsonSerializerSettings Settings = new JsonSerializerSettings
        {
            NullValueHandling = NullValueHandling.Ignore,
            MissingMemberHandling = MissingMemberHandling.Ignore,
            DateParseHandling = DateParseHandling.None
        };

        public static T Read<T>(string file) where T : class
        {
            try
            {
                if (!File.Exists(file)) return null;
                using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                using (var reader = new StreamReader(stream, Encoding.UTF8, true))
                {
                    var text = reader.ReadToEnd();
                    if (string.IsNullOrWhiteSpace(text)) return null;
                    return JsonConvert.DeserializeObject<T>(text, Settings);
                }
            }
            catch
            {
                return null;
            }
        }

        public static void Write<T>(string file, T value)
        {
            var directory = Path.GetDirectoryName(file);
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
            var temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            var text = JsonConvert.SerializeObject(value, Formatting.Indented, Settings) + Environment.NewLine;
            File.WriteAllText(temp, text, new UTF8Encoding(false));
            if (File.Exists(file))
            {
                try
                {
                    File.Replace(temp, file, null);
                    return;
                }
                catch
                {
                    /* fall through to move */
                }
            }
            if (File.Exists(file)) File.Delete(file);
            File.Move(temp, file);
        }
    }
}
