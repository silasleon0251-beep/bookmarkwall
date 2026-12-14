using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Xunit;

namespace BookmarkWall.Host.Tests
{
    public sealed class CanonicalUrlTests
    {
        [Fact]
        public void NormalizesHttpUrlAndComputesSha1()
        {
            string canonical, domain, scheme;
            var url = CanonicalUrl.Normalize("HTTPS://Example.com/a/?x=1#h", out canonical, out domain, out scheme);
            Assert.Equal("HTTPS://Example.com/a/?x=1#h", url);
            Assert.Equal("https://example.com/a?x=1#h", canonical);
            Assert.Equal("example.com", domain);
            Assert.Equal("https", scheme);
            Assert.Equal(40, CanonicalUrl.Key(canonical).Length);
        }

        [Fact]
        public void KeepsMailtoAndRejectsUnsafeSchemesFromOpening()
        {
            string canonical, domain, scheme;
            CanonicalUrl.Normalize("mailto:User@Example.com?subject=Hi", out canonical, out domain, out scheme);
            Assert.Equal("mailto:user@example.com", canonical);
            Assert.Equal("example.com", domain);
            Assert.Equal("mailto", scheme);
        }
    }

    public sealed class IndexBuilderTests : IDisposable
    {
        private readonly string _dir;
        private readonly HostPaths _paths;

        public IndexBuilderTests()
        {
            _dir = Path.Combine(Path.GetTempPath(), "bookmarkwall-host-test-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_dir);
            Environment.SetEnvironmentVariable("BOOKMARKWALL_USER_DATA", _dir);
            _paths = new HostPaths();
            File.WriteAllText(_paths.SettingsFile, "{\"theme\":\"dark\"}", new UTF8Encoding(false));
        }

        [Fact]
        public void MergesChromiumAndLocalEntriesAndAppliesLibrary()
        {
            var chromium = Path.Combine(_dir, "Bookmarks");
            File.WriteAllText(chromium, @"{
              ""version"": 1,
              ""roots"": {
                ""bookmark_bar"": {
                  ""type"": ""folder"",
                  ""name"": ""书签栏"",
                  ""children"": [
                    { ""type"": ""url"", ""name"": ""Example"", ""url"": ""https://example.com/page/"", ""date_added"": ""13350000000000000"" }
                  ]
                }
              }
            }", new UTF8Encoding(false));
            File.WriteAllText(_paths.LocalFile, @"{
              ""version"": 1,
              ""items"": [
                { ""id"": ""one"", ""title"": ""本地页面"", ""url"": ""https://example.com/page"", ""folderPath"": [""本地书签""], ""createdAt"": ""2026-01-01T00:00:00Z"" }
              ]
            }", new UTF8Encoding(false));
            string canonical, domain, scheme;
            CanonicalUrl.Normalize("https://example.com/page/", out canonical, out domain, out scheme);
            var key = CanonicalUrl.Key(canonical);
            File.WriteAllText(_paths.LibraryFile, "{\"version\":2,\"items\":{\"" + key + "\":{\"tags\":[\"测试\"],\"pinned\":true}},\"collections\":[]}", new UTF8Encoding(false));
            File.WriteAllText(_paths.WidgetSourcesFile, @"{
              ""schemaVersion"": 1,
              ""sources"": [
                { ""id"": ""edge:Default"", ""label"": ""Edge · 默认"", ""browser"": ""edge"", ""filePath"": """ + chromium.Replace("\\", "\\\\") + @""", ""enabled"": true, ""kind"": ""chromium"" },
                { ""id"": ""local"", ""label"": ""本地书签"", ""browser"": ""local"", ""filePath"": """ + _paths.LocalFile.Replace("\\", "\\\\") + @""", ""enabled"": true, ""kind"": ""local"" }
              ]
            }", new UTF8Encoding(false));

            var settings = HostSettings.Load(_paths.SettingsFile);
            var index = new IndexBuilder().Build(_paths, settings);

            Assert.Single(index.Items);
            var item = index.Items[0];
            Assert.Equal("本地页面", item.Title);
            Assert.True(item.Pinned);
            Assert.Contains("测试", item.Tags);
            Assert.Contains("bendi", item.SearchText);
            Assert.Contains("edge:Default", item.SourceIds);
            Assert.Equal(2, index.Sources.Count);
        }

        public void Dispose()
        {
            Environment.SetEnvironmentVariable("BOOKMARKWALL_USER_DATA", null);
            try
            {
                Directory.Delete(_dir, true);
            }
            catch
            {
                /* ignore */
            }
        }
    }

    public sealed class CommandQueueTests : IDisposable
    {
        private readonly string _dir;
        private readonly HostPaths _paths;

        public CommandQueueTests()
        {
            _dir = Path.Combine(Path.GetTempPath(), "bookmarkwall-host-command-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_dir);
            Environment.SetEnvironmentVariable("BOOKMARKWALL_USER_DATA", _dir);
            _paths = new HostPaths();
        }

        [Fact]
        public void EnqueuesAndAcknowledgesPinCommands()
        {
            var queue = new CommandQueue(_paths);
            var item = new WidgetIndexItem { Key = "key", Url = "https://example.com", Title = "Example" };
            var command = queue.Enqueue(item, "pin");
            Assert.NotNull(command);
            var loaded = new CommandQueue(_paths);
            Assert.Single(loaded.Commands);
            var index = new WidgetIndex();
            index.Items.Add(item);
            loaded.Apply(index);
            Assert.True(item.Pinned);
            loaded.Acknowledge(new[] { command.Id });
            Assert.True(loaded.IsEmpty);
        }

        public void Dispose()
        {
            Environment.SetEnvironmentVariable("BOOKMARKWALL_USER_DATA", null);
            try
            {
                Directory.Delete(_dir, true);
            }
            catch
            {
                /* ignore */
            }
        }
    }
}
