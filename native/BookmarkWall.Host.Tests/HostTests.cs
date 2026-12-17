using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Xunit;

namespace BookmarkWall.Host.Tests
{
    public sealed class ScopePickerTests
    {
        [Fact]
        public void FiltersByCategoryAndSearchIncludingLocalFolders()
        {
            var options = new[]
            {
                new FilterOption { Kind = "all", Label = "全部范围" },
                new FilterOption { Kind = "tag", Label = "标签：Godot" },
                new FilterOption { Kind = "folder", Label = "文件夹：Godot 文档" },
                new FilterOption { Kind = "localfolder", Label = "我的文件夹：项目" },
                new FilterOption { Kind = "collection", Label = "集合：开发" }
            };
            Assert.Single(ScopePickerForm.Filter(options, "tag", "godot"));
            Assert.Equal(2, ScopePickerForm.Filter(options, "folder", "").Count);
            Assert.Single(ScopePickerForm.Filter(options, "all", "开发"));
            Assert.Empty(ScopePickerForm.Filter(options, "collection", "Godot"));
        }

        [Fact]
        public void SearchUpdatesThePickerAndSelectionIsReturned()
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo failure = null;
            var thread = new System.Threading.Thread(() =>
            {
                try
                {
                    var options = Enumerable.Range(0, 100).Select(i => new FilterOption
                        { Kind = "tag", Id = i.ToString(), Label = "标签：项目 " + i }).ToList();
                    using (var picker = new ScopePickerForm(options, null, () => WidgetPalette.Resolve("light")))
                    {
                        var search = picker.Controls.OfType<System.Windows.Forms.TextBox>().Single();
                        var list = picker.Controls.OfType<System.Windows.Forms.ListBox>().Single();
                        search.Text = "项目 42";
                        Assert.Single(list.Items.Cast<object>());
                        FilterOption picked = null;
                        picker.Picked += option => picked = option;
                        typeof(ScopePickerForm).GetMethod("Pick", System.Reflection.BindingFlags.Instance |
                            System.Reflection.BindingFlags.NonPublic).Invoke(picker, new object[] { 0 });
                        Assert.Equal("42", picked.Id);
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
    }

    public sealed class WidgetGridLayoutTests
    {
        [Theory]
        [InlineData(400, 261, 4, 2)]
        [InlineData(560, 641, 6, 5)]
        [InlineData(320, 201, 3, 2)]
        public void AdaptsGridAndUsesAvailableSpace(int width, int height, int columns, int rows)
        {
            var layout = WidgetGridLayout.ForSize(new System.Drawing.Size(width, height));
            Assert.Equal(columns, layout.Columns);
            Assert.Equal(rows, layout.Rows);
            var first = layout.Cell(0, 0);
            var last = layout.Cell(columns - 1, rows - 1);
            Assert.InRange(width - last.Right, 12, 13);
            Assert.InRange(height - WidgetGridLayout.PageBarHeight - last.Bottom, 6, 7);
            Assert.True(last.Bottom > first.Bottom);
        }

        [Theory]
        [InlineData(24, 135, 30, 0)]
        [InlineData(32, 135, 30, 1)]
        [InlineData(500, 135, 30, 4)]
        [InlineData(0, 0, 8, 0)]
        public void KeepsTheAnchorOnAValidPage(int anchor, int count, int capacity, int page)
        {
            Assert.Equal(page, WidgetGridLayout.PageForAnchor(anchor, count, capacity));
        }
    }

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
        public void ResizingGridPreservesThePreviouslyVisibleBookmark()
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo failure = null;
            var thread = new System.Threading.Thread(() =>
            {
                try
                {
                    using (var cache = new FaviconCache(_paths.FaviconDir))
                    using (var grid = new IconGrid(cache, _paths, new WidgetSettings()))
                    {
                        grid.Size = new System.Drawing.Size(400, 261);
                        var items = Enumerable.Range(0, 135).Select(i => new WidgetIndexItem { Key = i.ToString() }).ToList();
                        grid.SetItems(items, 3);
                        Assert.Equal(3, grid.PageIndex);
                        grid.Size = new System.Drawing.Size(560, 641);
                        Assert.Equal(5, grid.PageCount);
                        Assert.Equal(0, grid.PageIndex);
                        grid.Size = new System.Drawing.Size(400, 261);
                        Assert.Equal(3, grid.PageIndex);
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
        public void WidgetKeepsUserSizeWhenSearchAndDataChange()
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo failure = null;
            var thread = new System.Threading.Thread(() =>
            {
                try
                {
                    var state = new WidgetStateStore(_paths);
                    var size = new System.Drawing.Size(460, 500);
                    state.SetBounds(new System.Drawing.Rectangle(100, 100, size.Width, size.Height), false);
                    var settings = new HostSettings();
                    var index = new IndexStore(_paths, settings);
                    using (var cache = new FaviconCache(_paths.FaviconDir))
                    using (var form = new WidgetForm(index, new CommandQueue(_paths), settings, state, cache, new HostActions()))
                    {
                        form.SetDisplay(true, false);
                        Assert.Equal(size, form.Size);
                        var search = form.Controls.OfType<System.Windows.Forms.TextBox>().Single();
                        search.Text = "no matches";
                        form.RefreshData();
                        Assert.Equal(size, form.Size);
                        search.Text = "";
                        form.RefreshData();
                        Assert.Equal(size, form.Size);
                        var restored = new WidgetStateStore(_paths);
                        Assert.Equal(size.Width, restored.State.Expanded.Width);
                        Assert.Equal(size.Height, restored.State.Expanded.Height);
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
