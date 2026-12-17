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
                command = new WidgetCommand
                {
                    Id = Guid.NewGuid().ToString("N"),
                    Type = type,
                    Key = item.Key,
                    Url = item.Url,
                    CreatedAt = DateTime.UtcNow.ToString("o")
                };
                _data.Commands.Add(command);
                if (!SaveLocked())
                {
                    _data.Commands.Remove(command);
                    return null;
                }
            }
            RaiseAdded(command);
            return command;
        }

        private void RaiseAdded(WidgetCommand command)
        {
            var handler = CommandAdded;
            if (handler != null) handler(command);
        }

        public List<WidgetIndexItem> Preview(IList<WidgetIndexItem> items)
        {
            List<WidgetCommand> commands;
            lock (_gate) commands = _data.Commands.ToList();
            if (commands.Count == 0) return items as List<WidgetIndexItem> ?? items.ToList();
            var keys = new HashSet<string>(commands.Where(c => c.Key != null).Select(c => c.Key));
            var changed = new Dictionary<string, WidgetIndexItem>();
            var copy = new List<WidgetIndexItem>(items.Count);
            foreach (var item in items)
            {
                if (item.Key != null && keys.Contains(item.Key) && !changed.ContainsKey(item.Key))
                {
                    var clone = item.CloneForDisplay();
                    changed[item.Key] = clone;
                    copy.Add(clone);
                }
                else copy.Add(item);
            }
            foreach (var command in commands)
                if (command.Key != null && changed.TryGetValue(command.Key, out var item)) ApplyCommand(item, command);
            return copy;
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
                ApplyCommand(item, command);
            }
        }

        private static void ApplyCommand(WidgetIndexItem item, WidgetCommand command)
        {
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

        public bool Acknowledge(IEnumerable<string> ids)
        {
            var set = new HashSet<string>(ids ?? Enumerable.Empty<string>());
            if (set.Count == 0) return false;
            lock (_gate)
            {
                var previous = _data.Commands;
                _data.Commands = previous.Where(c => !set.Contains(c.Id)).ToList();
                if (SaveLocked()) return true;
                _data.Commands = previous;
                return false;
            }
        }

        private bool SaveLocked()
        {
            try
            {
                JsonFile.Write(_paths.WidgetCommandsFile, _data);
                return true;
            }
            catch (Exception ex)
            {
                HostLog.Warn("command queue save failed: " + ex.Message);
                return false;
            }
        }
    }
}
