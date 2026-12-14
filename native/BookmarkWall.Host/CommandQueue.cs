using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace BookmarkWall.Host
{
    internal sealed class CommandQueue
    {
        private readonly object _gate = new object();
        private readonly HostPaths _paths;
        private CommandFile _data = new CommandFile();

        public event Action<WidgetCommand> CommandAdded;

        public CommandQueue(HostPaths paths)
        {
            _paths = paths;
            _data = JsonFile.Read<CommandFile>(paths.WidgetCommandsFile) ?? new CommandFile();
            _data.Commands = _data.Commands ?? new List<WidgetCommand>();
        }

        public IReadOnlyList<WidgetCommand> Commands
        {
            get
            {
                lock (_gate) return _data.Commands.ToList();
            }
        }

        public bool IsEmpty
        {
            get
            {
                lock (_gate) return _data.Commands.Count == 0;
            }
        }

        public WidgetCommand Enqueue(WidgetIndexItem item, string type)
        {
            if (item == null) return null;
            WidgetCommand command;
            lock (_gate)
            {
                if (type == "opened")
                {
                    var existing = _data.Commands.FirstOrDefault(c => c.Type == "opened" && c.Key == item.Key);
                    if (existing != null)
                    {
                        existing.CreatedAt = DateTime.UtcNow.ToString("o");
                        SaveLocked();
                        RaiseAdded(existing);
                        return existing;
                    }
                }
                command = new WidgetCommand
                {
                    Id = Guid.NewGuid().ToString("N"),
                    Type = type,
                    Key = item.Key,
                    Url = item.Url,
                    CreatedAt = DateTime.UtcNow.ToString("o")
                };
                _data.Commands.Add(command);
                if (_data.Commands.Count > 500) _data.Commands.RemoveRange(0, _data.Commands.Count - 500);
                SaveLocked();
            }
            RaiseAdded(command);
            return command;
        }

        private void RaiseAdded(WidgetCommand command)
        {
            var handler = CommandAdded;
            if (handler != null) handler(command);
        }

        public void Apply(WidgetIndex index)
        {
            if (index == null) return;
            ApplyTo(index.Items);
        }

        public void ApplyTo(IList<WidgetIndexItem> items)
        {
            if (items == null) return;
            List<WidgetCommand> commands;
            lock (_gate) commands = _data.Commands.ToList();
            foreach (var command in commands)
            {
                var item = items.FirstOrDefault(i => i.Key == command.Key);
                if (item == null) continue;
                switch (command.Type)
                {
                    case "pin": item.Pinned = true; break;
                    case "unpin": item.Pinned = false; break;
                    case "hide": item.Hidden = true; break;
                    case "unhide": item.Hidden = false; break;
                    case "opened":
                        item.OpenCount++;
                        item.LastOpenedAt = command.CreatedAt;
                        break;
                }
            }
        }

        public void Acknowledge(IEnumerable<string> ids)
        {
            var set = new HashSet<string>(ids ?? Enumerable.Empty<string>());
            if (set.Count == 0) return;
            lock (_gate)
            {
                _data.Commands.RemoveAll(c => set.Contains(c.Id));
                SaveLocked();
            }
        }

        public void Clear()
        {
            lock (_gate)
            {
                _data.Commands.Clear();
                SaveLocked();
            }
        }

        private void SaveLocked()
        {
            try
            {
                JsonFile.Write(_paths.WidgetCommandsFile, _data);
            }
            catch (Exception ex)
            {
                HostLog.Warn("command queue save failed: " + ex.Message);
            }
        }
    }
}
