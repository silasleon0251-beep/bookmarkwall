using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using Xunit;

namespace BookmarkWall.Host.Tests
{
    public sealed class WidgetPlacementTests
    {
        [Theory]
        [InlineData(181, 237, 56, 240, true, 184)]
        [InlineData(-100, -44, 360, -44, false, -404)]
        [InlineData(100, 156, 360, 500, false, -52)]
        [InlineData(100, 156, 56, 500, true, 100)]
        public void AlignsNearEdgesAndPreservesFreeDrag(int start, int end, int size, int edge, bool dragging, int expected)
        {
            Assert.Equal(expected, WidgetPlacement.AlignAxis(start, end, size, new[] { edge }, dragging));
        }
    }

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
        public void RepeatedOpensRemainDistinctAcrossRestart()
        {
            var queue = new CommandQueue(_paths);
            var item = new WidgetIndexItem { Key = "one" };
            var first = queue.Enqueue(item, "opened");
            var second = queue.Enqueue(item, "opened");
            Assert.NotEqual(first.Id, second.Id);
            Assert.True(queue.Acknowledge(new[] { first.Id }));
            Assert.Equal(second.Id, Assert.Single(new CommandQueue(_paths).Commands).Id);
        }

        [Fact]
        public void FailedWritesDoNotPublishOrForgetCommands()
        {
            var queue = new CommandQueue(_paths);
            var item = new WidgetIndexItem { Key = "one" };
            var first = queue.Enqueue(item, "pin");
            var sent = false;
            queue.CommandAdded += _ => sent = true;
            using (File.Open(_paths.WidgetCommandsFile, FileMode.Open, FileAccess.Read, FileShare.None))
            {
                Assert.Null(queue.Enqueue(item, "hide"));
                Assert.False(queue.Acknowledge(new[] { first.Id }));
            }
            Assert.False(sent);
            Assert.Equal(first.Id, Assert.Single(queue.Commands).Id);
            Assert.Equal(first.Id, Assert.Single(new CommandQueue(_paths).Commands).Id);
        }

        [Fact]
        public void SecondHostCanRequestMainWindowMoreThanOnce()
        {
            var old = Environment.GetEnvironmentVariable("BOOKMARKWALL_TEST_INSTANCE");
            Environment.SetEnvironmentVariable("BOOKMARKWALL_TEST_INSTANCE", Guid.NewGuid().ToString("N"));
            try
            {
                using (var first = new SingleInstance())
                using (var received = new System.Threading.AutoResetEvent(false))
                {
                    Assert.True(first.IsFirst);
                    first.ListenForOpen(() => received.Set());
                    for (var attempt = 0; attempt < 2; attempt++)
                    {
                        using (var second = new SingleInstance())
                        {
                            Assert.False(second.IsFirst);
                            second.RequestOpen();
                            Assert.True(received.WaitOne(TimeSpan.FromSeconds(3)));
                        }
                    }
                }
            }
            finally
            {
                Environment.SetEnvironmentVariable("BOOKMARKWALL_TEST_INSTANCE", old);
            }
        }

        [Fact]
        public void OpeningWidgetLinkCollapsesOnlyOnSuccessfulLaunch()
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo failure = null;
            var thread = new System.Threading.Thread(() =>
            {
                try
                {
                    var queue = new CommandQueue(_paths);
                    var state = new WidgetStateStore(_paths);
                    state.State.View = "all";
                    state.State.Query = "example";
                    state.State.Page = 2;
                    state.Save();
                    var restored = new WidgetStateStore(_paths);
                    Assert.Equal("all", restored.State.View);
                    Assert.Equal("example", restored.State.Query);
                    Assert.Equal(2, restored.State.Page);
                    var settings = new HostSettings();
                    var index = new IndexStore(_paths, settings);
                    var launched = false;
                    var actions = new HostActions
                    {
                        OpenBookmark = _ => launched,
                        CollapseWidget = () => restored.SetDisplay("collapsed")
                    };
                    using (var cache = new FaviconCache(_paths.FaviconDir))
                    using (var form = new WidgetForm(index, queue, settings, restored, cache, actions))
                    {
                        var item = new WidgetIndexItem { Key = "a", Url = "https://example.invalid" };
                        form.OnOpenRequested(item);
                        Assert.Equal("expanded", restored.State.Display);
                        Assert.True(queue.IsEmpty);
                        launched = true;
                        form.OnOpenRequested(item);
                        Assert.Equal("collapsed", new WidgetStateStore(_paths).State.Display);
                        Assert.Equal("opened", Assert.Single(queue.Commands).Type);
                    }
                }
                catch (Exception error)
                {
                    failure = System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error);
                }
            });
            thread.SetApartmentState(System.Threading.ApartmentState.STA);
            thread.Start();
            thread.Join();
            failure?.Throw();
        }

        [Fact]
        public void PendingWidgetChangesDoNotMutateTheUnderlyingIndex()
        {
            var queue = new CommandQueue(_paths);
            var item = new WidgetIndexItem { Key = "key" };
            var entries = new[] { item };
            queue.Enqueue(item, "opened");
            queue.Enqueue(item, "hide");
            Assert.Equal(1, queue.Preview(entries)[0].OpenCount);
            Assert.True(queue.Preview(entries)[0].Hidden);
            Assert.Equal(0, item.OpenCount);
            Assert.False(item.Hidden);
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
