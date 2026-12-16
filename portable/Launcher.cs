using System;
using System.Diagnostics;
using System.IO;
using System.Text;

class Launcher {
    static string Quote(string value) { return "\"" + value.Replace("\"", "\\\"") + "\""; }
    static int Main(string[] args) {
        Console.OutputEncoding = Encoding.UTF8;
        string root = AppDomain.CurrentDomain.BaseDirectory;
        try {
            if (!Environment.Is64BitOperatingSystem) throw new Exception("Windows 64비트 PC에서 실행해주세요.");
            string python = Path.Combine(root, "runtime", "python.exe");
            string script = Path.Combine(root, "run_exhibition.py");
            if (!File.Exists(python) || !File.Exists(script)) throw new Exception("ZIP 전체를 압축 해제한 뒤 실행해주세요.");
            StringBuilder arguments = new StringBuilder(Quote(script));
            foreach (string arg in args) arguments.Append(" ").Append(Quote(arg));
            ProcessStartInfo info = new ProcessStartInfo(python, arguments.ToString());
            info.WorkingDirectory = root;
            info.UseShellExecute = false;
            info.EnvironmentVariables["PYTHONUTF8"] = "1";
            info.EnvironmentVariables["PYTHONDONTWRITEBYTECODE"] = "1";
            using (Process child = Process.Start(info)) {
                Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e) { e.Cancel = true; };
                child.WaitForExit();
                if (child.ExitCode != 0 && !Console.IsInputRedirected) {
                    Console.WriteLine("문제를 확인한 뒤 아무 키나 눌러 창을 닫으세요.");
                    Console.ReadKey(true);
                }
                return child.ExitCode;
            }
        } catch (Exception error) {
            Console.WriteLine("실행 실패: " + error.Message);
            if (!Console.IsInputRedirected) Console.ReadKey(true);
            return 1;
        }
    }
}
