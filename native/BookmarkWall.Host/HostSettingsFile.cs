using System;
using System.IO;
using Newtonsoft.Json.Linq;

namespace BookmarkWall.Host
{
    internal static class HostSettingsFile
    {
        public static void UpdateWidget(string file, Action<JObject> update)
        {
            try
            {
                JObject root = null;
                if (File.Exists(file))
                {
                    var text = File.ReadAllText(file);
                    if (!string.IsNullOrWhiteSpace(text)) root = JObject.Parse(text);
                }
                root = root ?? new JObject();
                var widget = root["widget"] as JObject;
                if (widget == null)
                {
                    widget = new JObject();
                    root["widget"] = widget;
                }
                update(widget);
                JsonFile.Write(file, root);
            }
            catch (Exception ex)
            {
                HostLog.Warn("settings write failed: " + ex.Message);
            }
        }
    }
}
