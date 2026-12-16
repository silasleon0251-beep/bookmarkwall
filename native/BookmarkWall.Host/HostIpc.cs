using System;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Newtonsoft.Json.Linq;

namespace BookmarkWall.Host
{
    internal sealed class HostIpc : IDisposable
    {
        public static readonly string PipeName = "BookmarkWall.Host.v1" +
            (Environment.GetEnvironmentVariable("BOOKMARKWALL_TEST_INSTANCE") ?? "");
        private readonly object _gate = new object();
        private Thread _thread;
        private volatile bool _running;
        private StreamWriter _writer;
        private StreamReader _reader;
        private bool _mainConnected;

        public event Action<JObject> Message;

        public bool IsConnected
        {
            get
            {
                lock (_gate) return _writer != null && _mainConnected;
            }
        }

        public void Start()
        {
            if (_running) return;
            _running = true;
            _thread = new Thread(ServerLoop) { IsBackground = true, Name = "BookmarkWall.Host.Ipc" };
            _thread.Start();
        }

        private void ServerLoop()
        {
            while (_running)
            {
                NamedPipeServerStream server = null;
                try
                {
                    var security = new PipeSecurity();
                    var user = WindowsIdentity.GetCurrent().User;
                    if (user != null)
                    {
                        security.AddAccessRule(new PipeAccessRule(user, PipeAccessRights.FullControl, AccessControlType.Allow));
                    }
                    server = new NamedPipeServerStream(
                        PipeName,
                        PipeDirection.InOut,
                        1,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous,
                        64 * 1024,
                        64 * 1024,
                        security);
                    server.WaitForConnection();
                    using (var reader = new StreamReader(server, new UTF8Encoding(false), false, 64 * 1024, true))
                    using (var writer = new StreamWriter(server, new UTF8Encoding(false), 64 * 1024, true) { AutoFlush = true })
                    {
                        lock (_gate)
                        {
                            _reader = reader;
                            _writer = writer;
                        }
                        string line;
                        while (_running && (line = reader.ReadLine()) != null)
                        {
                            if (string.IsNullOrWhiteSpace(line)) continue;
                            try
                            {
                                var message = JObject.Parse(line);
                                var type = (string)message["type"];
                                lock (_gate)
                                {
                                    if (type == "main-opened") _mainConnected = true;
                                    else if (type == "main-closed") _mainConnected = false;
                                }
                                var handler = Message;
                                if (handler != null) handler(message);
                            }
                            catch (Exception ex)
                            {
                                HostLog.Warn("pipe message ignored: " + ex.Message);
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    if (_running) HostLog.Warn("pipe server loop: " + ex.Message);
                }
                finally
                {
                    lock (_gate)
                    {
                        _writer = null;
                        _reader = null;
                        _mainConnected = false;
                    }
                    try
                    {
                        if (server != null) server.Dispose();
                    }
                    catch
                    {
                        /* ignore */
                    }
                }
                Thread.Sleep(250);
            }
        }

        public bool Send(JObject message)
        {
            if (message == null) return false;
            lock (_gate)
            {
                if (_writer == null) return false;
                try
                {
                    _writer.WriteLine(message.ToString(Newtonsoft.Json.Formatting.None));
                    _writer.Flush();
                    return true;
                }
                catch (Exception ex)
                {
                    HostLog.Warn("pipe send failed: " + ex.Message);
                    _writer = null;
                    return false;
                }
            }
        }

        public static bool TrySendOnce(JObject message)
        {
            try
            {
                using (var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                {
                    client.Connect(900);
                    using (var writer = new StreamWriter(client, new UTF8Encoding(false)) { AutoFlush = true })
                    {
                        writer.WriteLine(message.ToString(Newtonsoft.Json.Formatting.None));
                    }
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        public void Dispose()
        {
            _running = false;
            try
            {
                lock (_gate)
                {
                    if (_writer != null) _writer.Dispose();
                    if (_reader != null) _reader.Dispose();
                }
            }
            catch
            {
                /* ignore */
            }
        }
    }
}
