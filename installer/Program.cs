using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

namespace StormReader.Installer
{
    public sealed class VolumetricButton : Button
    {
        public Color PrimaryColor { get; set; } = Color.FromArgb(139, 92, 246);
        public Color SecondaryColor { get; set; } = Color.FromArgb(6, 182, 212);
        public bool IsPrimary { get; set; } = false;
        private bool _hover = false;
        private bool _pressed = false;

        public VolumetricButton()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.UserPaint, true);
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            UseMnemonic = false;
            Cursor = Cursors.Hand;
        }

        protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { _hover = false; _pressed = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnMouseDown(MouseEventArgs mevent) { _pressed = true; Invalidate(); base.OnMouseDown(mevent); }
        protected override void OnMouseUp(MouseEventArgs mevent) { _pressed = false; Invalidate(); base.OnMouseUp(mevent); }

        protected override void OnPaint(PaintEventArgs pevent)
        {
            var g = pevent.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent?.BackColor ?? Color.FromArgb(13, 11, 24));

            int offset = _pressed ? 2 : (_hover ? -1 : 0);
            Rectangle rect = new Rectangle(1, 2 + Math.Max(0, offset), Width - 3, Height - 5);
            using var path = InstallerForm.GetRoundedRectPath(rect, 9);

            if (!_pressed)
            {
                Rectangle shadowRect = new Rectangle(1, 4, Width - 3, Height - 5);
                using var shadowPath = InstallerForm.GetRoundedRectPath(shadowRect, 9);
                using var shadowBrush = new SolidBrush(Color.FromArgb(140, 0, 0, 0));
                g.FillPath(shadowBrush, shadowPath);
            }

            Color c1 = IsPrimary ? PrimaryColor : Color.FromArgb(_hover ? 46 : 34, _hover ? 38 : 28, _hover ? 82 : 62);
            Color c2 = IsPrimary ? SecondaryColor : Color.FromArgb(23, 19, 43);
            using (var grad = new LinearGradientBrush(rect, c1, c2, 135f))
            {
                g.FillPath(grad, path);
            }

            using (var topPen = new Pen(Color.FromArgb(_hover ? 140 : 90, 255, 255, 255), 1.2f))
            {
                g.DrawPath(topPen, path);
            }

            TextRenderer.DrawText(g, Text, Font, rect, ForeColor, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
        }
    }

    public sealed class StormCheckBox : CheckBox
    {
        public Color AccentColor { get; set; } = Color.FromArgb(139, 92, 246);
        public bool IsDayTheme { get; set; } = false;
        private bool _hover = false;

        public StormCheckBox()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw | ControlStyles.UserPaint, true);
            AutoSize = false;
            Height = 22;
            Width = 780;
            UseMnemonic = false;
            Cursor = Cursors.Hand;
        }

        protected override void OnMouseEnter(EventArgs e) { _hover = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { _hover = false; Invalidate(); base.OnMouseLeave(e); }
        protected override void OnCheckedChanged(EventArgs e) { Invalidate(); base.OnCheckedChanged(e); }

        protected override void OnPaint(PaintEventArgs pevent)
        {
            var g = pevent.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent?.BackColor ?? Color.FromArgb(13, 11, 24));

            int boxSize = 16;
            int by = (Height - boxSize) / 2;
            var boxRect = new Rectangle(1, by, boxSize, boxSize);
            using var boxPath = InstallerForm.GetRoundedRectPath(boxRect, 3);

            if (Checked)
            {
                using var fill = new SolidBrush(AccentColor);
                g.FillPath(fill, boxPath);
                using var topPen = new Pen(Color.FromArgb(90, 255, 255, 255), 1f);
                g.DrawPath(topPen, boxPath);
            }
            else
            {
                Color bg = IsDayTheme ? Color.White : Color.FromArgb(24, 20, 44);
                Color border = _hover ? AccentColor : (IsDayTheme ? Color.FromArgb(120, 130, 145) : Color.FromArgb(148, 136, 188));
                using var fill = new SolidBrush(bg);
                g.FillPath(fill, boxPath);
                using var pen = new Pen(border, 1.5f);
                g.DrawPath(pen, boxPath);
            }

            var textRect = new Rectangle(boxSize + 10, 0, Math.Max(10, Width - boxSize - 12), Height);
            TextRenderer.DrawText(g, Text, Font, textRect, ForeColor, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
        }
    }

    public sealed class InstallerForm : Form
    {
        private const string AppDisplayName = "STORM READER";
        private const string AppVersion = "1.0.1";
        private const string AppFolderName = "STORM READER";
        private const string ExeName = "STORM READER.exe";
        private const string UninstallSubKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\STORM READER";

        private Panel headerPanel = null!;
        private Panel bodyPanel = null!;
        private Panel bottomPanel = null!;
        private Label lblTitle = null!;
        private Label lblSubtitle = null!;
        private Label lblModeTitle = null!;
        private RadioButton rbStandard = null!;
        private RadioButton rbPortable = null!;
        private Label lblPathTitle = null!;
        private TextBox txtInstallPath = null!;
        private VolumetricButton btnBrowse = null!;
        private Label lblDropHint = null!;
        private Label lblOptionsTitle = null!;

        private StormCheckBox chkDesktop = null!;
        private StormCheckBox chkStartMenu = null!;
        private StormCheckBox chkAssociate = null!;
        private StormCheckBox chkFirewall = null!;
        private StormCheckBox chkInstallCert = null!;
        private StormCheckBox chkRunAfter = null!;

        private ComboBox cmbLang = null!;
        private ComboBox cmbTheme = null!;
        private ComboBox cmbAccent = null!;

        private ProgressBar progressBar = null!;
        private Label lblStatus = null!;
        private VolumetricButton btnCancel = null!;
        private VolumetricButton btnInstall = null!;

        private Bitmap? _headerLogoBitmap;
        private bool isInstalling = false;
        private bool isDayTheme = false;
        private Color currentAccent = Color.FromArgb(139, 92, 246);
        private string currentLang = "ru";
        private string? detectedInstallLocation;

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string appID);

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("shell32.dll")]
        private static extern void DragAcceptFiles(IntPtr hwnd, bool fAccept);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern uint DragQueryFile(IntPtr hDrop, uint iFile, System.Text.StringBuilder? lpszFile, int cch);

        [DllImport("shell32.dll")]
        private static extern void DragFinish(IntPtr hDrop);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool ChangeWindowMessageFilterEx(IntPtr hWnd, uint message, uint action, IntPtr pChangeFilterStruct);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool ChangeWindowMessageFilter(uint message, uint action);

        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DeleteFileW(string name);

        private const uint MSGFLT_ALLOW = 1;
        private const uint WM_DROPFILES = 0x0233;
        private const uint WM_COPYDATA = 0x004A;
        private const uint WM_COPYGLOBALDATA = 0x0049;
        private const int SHCNE_ASSOCCHANGED = 0x08000000;
        private const int SHCNF_IDLIST = 0x0000;

        private static readonly Dictionary<string, string[]> L10n = new()
        {
            ["ru"] = new[] {
                $"Мастер установки • Версия {AppVersion}",
                "Режим установки:",
                $"📦 Стандартная установка в C:\\Program Files\\{AppFolderName}",
                "⚡ Портативный режим (Portable Mode - папка data/ и .portable, без реестра)",
                "Папка назначения (поддерживается Drag-and-Drop папки из Проводника):",
                "📂 Обзор...",
                "✨ Перетащите любую папку из Проводника Windows прямо в это окно (UAC UIPI активен)",
                "Параметры интеграции:",
                $"🖥️  Создать ярлык на Рабочем столе ({AppDisplayName}.lnk)",
                "🚀  Добавить в меню «Пуск» и список приложений Windows",
                "📚  Ассоциировать форматы книг (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Добавить в исключения Брандмауэра Windows (Inbound & Outbound)",
                "🔏  Зарегистрировать единый сертификат STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Запустить {AppDisplayName} сразу после завершения установки",
                "✖ Отмена",
                "⚡ Установить"
            },
            ["en"] = new[] {
                $"Setup Wizard • Version {AppVersion}",
                "Installation Mode:",
                $"📦 Standard Installation to C:\\Program Files\\{AppFolderName}",
                "⚡ Portable Mode (Creates .portable and data/ folder, zero registry writes)",
                "Destination Folder (Drag-and-Drop folder from Explorer supported):",
                "📂 Browse...",
                "✨ Drag & drop any folder from Windows Explorer directly into this window (UAC UIPI enabled)",
                "System Integration Options:",
                $"🖥️  Create Desktop Shortcut ({AppDisplayName}.lnk)",
                "🚀  Add to Windows Start Menu and Apps List",
                "📚  Associate e-book formats (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Add Windows Firewall Inbound & Outbound Exceptions",
                "🔏  Register Unified Certificate STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Launch {AppDisplayName} after installation",
                "✖ Cancel",
                "⚡ Install"
            },
            ["de"] = new[] {
                $"Installationsassistent • Version {AppVersion}",
                "Installationsmodus:",
                $"📦 Standardinstallation in C:\\Program Files\\{AppFolderName}",
                "⚡ Portabler Modus (.portable und data/-Ordner, ohne Registry)",
                "Zielordner (Drag-and-Drop aus dem Explorer):",
                "📂 Durchsuchen...",
                "✨ Ordner per Drag-and-Drop direkt in dieses Fenster ziehen",
                "Integrationsoptionen:",
                $"🖥️  Desktop-Verknupfung erstellen ({AppDisplayName}.lnk)",
                "🚀  Im Startmenu installieren",
                "📚  Buchformate verknupfen (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Windows-Firewall-Ausnahmen hinzufugen (Inbound & Outbound)",
                "🔏  Zertifikat STORM SERTIFICATE (SIGNATURE) registrieren",
                $"⚡  {AppDisplayName} nach der Installation starten",
                "✖ Abbrechen",
                "⚡ Installieren"
            },
            ["fr"] = new[] {
                $"Assistant d'installation • Version {AppVersion}",
                "Mode d'installation :",
                $"📦 Installation standard dans C:\\Program Files\\{AppFolderName}",
                "⚡ Mode Portable (.portable et dossier data/, sans registre)",
                "Dossier de destination (Glisser-deposer pris en charge) :",
                "📂 Parcourir...",
                "✨ Glissez-deposez un dossier depuis l'Explorateur dans cette fenetre",
                "Options d'integration :",
                $"🖥️  Creer un raccourci sur le Bureau ({AppDisplayName}.lnk)",
                "🚀  Ajouter au menu Demarrer",
                "📚  Associer les formats (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Ajouter aux exceptions du Pare-feu Windows (Inbound & Outbound)",
                "🔏  Enregistrer le certificat STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Lancer {AppDisplayName} apres l'installation",
                "✖ Annuler",
                "⚡ Installer"
            },
            ["zh"] = new[] {
                $"安装向导 • 版本 {AppVersion}",
                "安装模式：",
                $"📦 标准安装至 C:\\Program Files\\{AppFolderName}",
                "⚡ 便携模式 (.portable 与 data/ 目录，不写注册表)",
                "目标文件夹（支持拖放）：",
                "📂 浏览...",
                "✨ 支持将任意文件夹直接拖入此窗口",
                "系统集成选项：",
                $"🖥️  创建桌面快捷方式 ({AppDisplayName}.lnk)",
                "🚀  添加到开始菜单",
                "📚  关联电子书格式 (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  添加 Windows 防火墙例外规则 (Inbound & Outbound)",
                "🔏  注册统一证书 STORM SERTIFICATE (SIGNATURE)",
                $"⚡  安装完成后启动 {AppDisplayName}",
                "✖ 取消",
                "⚡ 安装"
            },
            ["ko"] = new[] {
                $"설치 마법사 • 버전 {AppVersion}",
                "설치 모드:",
                $"📦 표준 설치 (C:\\Program Files\\{AppFolderName})",
                "⚡ 포터블 모드 (.portable 및 data/ 폴더 생성)",
                "설치 경로 (드래그 앤 드롭 지원):",
                "📂 찾아보기...",
                "✨ 폴더를 이 창으로 직접 드래그하세요",
                "시스템 통합 옵션:",
                $"🖥️  바탕화면 바로가기 생성 ({AppDisplayName}.lnk)",
                "🚀  시작 메뉴에 등록",
                "📚  전자책 형식 연결 (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Windows 방화벽 예외 추가 (Inbound & Outbound)",
                "🔏  통합 인증서 STORM SERTIFICATE (SIGNATURE) 등록",
                $"⚡  설치 후 {AppDisplayName} 실행",
                "✖ 취소",
                "⚡ 설치"
            },
            ["ja"] = new[] {
                $"セットアップウィザード • バージョン {AppVersion}",
                "インストールモード:",
                $"📦 標準インストール (C:\\Program Files\\{AppFolderName})",
                "⚡ ポータブルモード (.portable と data/ を作成)",
                "インストール先フォルダ (ドラッグ＆ドロップ対応):",
                "📂 参照...",
                "✨ フォルダをこのウィンドウにドロップできます",
                "統合オプション:",
                $"🖥️  デスクトップにショートカットを作成 ({AppDisplayName}.lnk)",
                "🚀  スタートメニューに登録",
                "📚  電子書籍形式を関連付け (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Windows ファイアウォール例外を追加 (Inbound & Outbound)",
                "🔏  証明書 STORM SERTIFICATE (SIGNATURE) を登録",
                $"⚡  完了後に {AppDisplayName} を起動",
                "✖ キャンセル",
                "⚡ インストール"
            },
            ["es"] = new[] {
                $"Asistente de instalacion • Version {AppVersion}",
                "Modo de instalacion:",
                $"📦 Instalacion estandar en C:\\Program Files\\{AppFolderName}",
                "⚡ Modo Portatil (.portable y data/, sin registro)",
                "Carpeta de destino (Soporta arrastrar y soltar):",
                "📂 Examinar...",
                "✨ Arrastre una carpeta del Explorador a esta ventana",
                "Opciones de integracion:",
                $"🖥️  Crear icono en el Escritorio ({AppDisplayName}.lnk)",
                "🚀  Anadir al menu Inicio",
                "📚  Asociar formatos (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Anadir excepciones al Firewall de Windows (Inbound & Outbound)",
                "🔏  Registrar certificado STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Iniciar {AppDisplayName} al finalizar",
                "✖ Cancelar",
                "⚡ Instalar"
            },
            ["it"] = new[] {
                $"Procedura d'installazione • Versione {AppVersion}",
                "Modalita d'installazione:",
                $"📦 Installazione standard in C:\\Program Files\\{AppFolderName}",
                "⚡ Modalita Portatile (.portable e data/, senza registro)",
                "Cartella di destinazione (Drag-and-Drop supportato):",
                "📂 Sfoglia...",
                "✨ Trascina una cartella da Esplora file in questa finestra",
                "Opzioni di integrazione:",
                $"🖥️  Crea icona sul Desktop ({AppDisplayName}.lnk)",
                "🚀  Aggiungi al menu Start",
                "📚  Associa formati (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Aggiungi eccezioni a Windows Firewall (Inbound & Outbound)",
                "🔏  Registra certificato STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Avvia {AppDisplayName} dopo l'installazione",
                "✖ Annulla",
                "⚡ Installa"
            },
            ["pt"] = new[] {
                $"Assistente de Instalacao • Versao {AppVersion}",
                "Modo de instalacao:",
                $"📦 Instalacao padrao em C:\\Program Files\\{AppFolderName}",
                "⚡ Modo Portatil (.portable e data/, sem registro)",
                "Pasta de destino (Suporta arrastar e soltar):",
                "📂 Procurar...",
                "✨ Arraste qualquer pasta para esta janela",
                "Opcoes de integracao:",
                $"🖥️  Criar icone na Area de Trabalho ({AppDisplayName}.lnk)",
                "🚀  Adicionar ao menu Iniciar",
                "📚  Associar formatos (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Adicionar excecoes no Firewall do Windows (Inbound & Outbound)",
                "🔏  Registrar certificado STORM SERTIFICATE (SIGNATURE)",
                $"⚡  Iniciar {AppDisplayName} apos a instalacao",
                "✖ Cancelar",
                "⚡ Instalar"
            },
            ["hi"] = new[] {
                $"इंस्टॉलेशन विज़ार्ड • संस्करण {AppVersion}",
                "इंस्टॉलेशन मोड:",
                $"📦 मानक इंस्टॉलेशन (C:\\Program Files\\{AppFolderName})",
                "⚡ पोर्टेबल मोड (.portable और data/ फ़ोल्डर)",
                "गंतव्य फ़ोल्डर (ड्रैग-एंड-ड्रॉप समर्थित):",
                "📂 ब्राउज़ करें...",
                "✨ किसी भी फ़ोल्डर को सीधे इस विंडो में ड्रॉप करें",
                "एकीकरण विकल्प:",
                $"🖥️  डेस्कटॉप आइकन बनाएँ ({AppDisplayName}.lnk)",
                "🚀  स्टार्ट मेनू में जोड़ें",
                "📚  ई-बुक प्रारूप जोड़ें (.epub, .fb2, .pdf, .djvu, .mobi, .azw3, .cbz)",
                "🛡️  Windows फ़ायरवॉल अपवाद जोड़ें (Inbound & Outbound)",
                "🔏  प्रमाणपत्र STORM SERTIFICATE (SIGNATURE) पंजीकृत करें",
                $"⚡  इंस्टॉलेशन के बाद {AppDisplayName} चलाएँ",
                "✖ रद्द करें",
                "⚡ इंस्टॉल"
            }
        };

        public InstallerForm()
        {
            try { SetCurrentProcessExplicitAppUserModelID("STORM.READER.INSTALLER"); } catch { }
            detectedInstallLocation = DetectExistingInstall();
            LoadEmbeddedAssets();
            InitializeComponent();
            DetectAndApplyDefaultLanguage();
        }

        private static string? DetectExistingInstall()
        {
            try
            {
                using var k = Registry.CurrentUser.OpenSubKey(UninstallSubKey);
                var loc = k?.GetValue("InstallLocation") as string;
                if (!string.IsNullOrWhiteSpace(loc)) return loc;
            }
            catch { }
            return null;
        }

        private static string GetDefaultStandardPath(string? existing)
        {
            if (!string.IsNullOrWhiteSpace(existing)) return existing;
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), AppFolderName);
        }

        private void LoadEmbeddedAssets()
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                foreach (var name in asm.GetManifestResourceNames())
                {
                    if (name.EndsWith("app.ico", StringComparison.OrdinalIgnoreCase))
                    {
                        using var s = asm.GetManifestResourceStream(name);
                        if (s != null) this.Icon = new Icon(s);
                    }
                    else if (name.EndsWith("app_icon.png", StringComparison.OrdinalIgnoreCase))
                    {
                        using var s = asm.GetManifestResourceStream(name);
                        if (s != null)
                        {
                            using var ms = new MemoryStream();
                            s.CopyTo(ms);
                            ms.Position = 0;
                            using var fullBmp = new Bitmap(ms);
                            _headerLogoBitmap = new Bitmap(56, 56);
                            using var g = Graphics.FromImage(_headerLogoBitmap);
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.SmoothingMode = SmoothingMode.AntiAlias;
                            g.DrawImage(fullBmp, 0, 0, 56, 56);
                        }
                    }
                }
            }
            catch { }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int dark = 1;
                DwmSetWindowAttribute(this.Handle, 20, ref dark, sizeof(int));
                DragAcceptFiles(this.Handle, true);
                ChangeWindowMessageFilterEx(this.Handle, WM_DROPFILES, MSGFLT_ALLOW, IntPtr.Zero);
                ChangeWindowMessageFilterEx(this.Handle, WM_COPYDATA, MSGFLT_ALLOW, IntPtr.Zero);
                ChangeWindowMessageFilterEx(this.Handle, WM_COPYGLOBALDATA, MSGFLT_ALLOW, IntPtr.Zero);
                ChangeWindowMessageFilter(WM_DROPFILES, MSGFLT_ALLOW);
                ChangeWindowMessageFilter(WM_COPYDATA, MSGFLT_ALLOW);
                ChangeWindowMessageFilter(WM_COPYGLOBALDATA, MSGFLT_ALLOW);
            }
            catch { }
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == (int)WM_DROPFILES)
            {
                IntPtr hDrop = m.WParam;
                uint count = DragQueryFile(hDrop, 0xFFFFFFFF, null, 0);
                if (count > 0)
                {
                    var sb = new System.Text.StringBuilder(1024);
                    DragQueryFile(hDrop, 0, sb, sb.Capacity);
                    string droppedPath = sb.ToString();
                    if (!string.IsNullOrEmpty(droppedPath))
                    {
                        if (File.Exists(droppedPath))
                            droppedPath = Path.GetDirectoryName(droppedPath) ?? droppedPath;
                        txtInstallPath.Text = Path.Combine(droppedPath, AppFolderName);
                    }
                }
                DragFinish(hDrop);
                return;
            }
            base.WndProc(ref m);
        }

        public static GraphicsPath GetRoundedRectPath(Rectangle rect, int radius)
        {
            var path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(rect.X, rect.Y, d, d, 180, 90);
            path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
            path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
            path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private void InitializeComponent()
        {
            this.Text = $"{AppDisplayName} - STORM INSTALLER";
            this.ClientSize = new Size(840, 580);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.AllowDrop = true;
            this.BackColor = Color.FromArgb(13, 11, 24);
            this.ForeColor = Color.FromArgb(248, 250, 252);
            this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            headerPanel = new Panel
            {
                Location = new Point(0, 0),
                Size = new Size(840, 92),
                BackColor = Color.FromArgb(20, 16, 38)
            };
            headerPanel.Paint += (s, e) =>
            {
                e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
                e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                if (_headerLogoBitmap != null)
                {
                    e.Graphics.DrawImage(_headerLogoBitmap, new Rectangle(20, 18, 54, 54));
                }
                using var p = new Pen(currentAccent, 2f);
                e.Graphics.DrawLine(p, 0, headerPanel.Height - 1, headerPanel.Width, headerPanel.Height - 1);
            };

            lblTitle = new Label
            {
                Text = AppDisplayName,
                Font = new Font("Segoe UI", 15.5f, FontStyle.Bold),
                ForeColor = Color.White,
                AutoSize = true,
                UseMnemonic = false,
                Location = new Point(88, 18)
            };
            headerPanel.Controls.Add(lblTitle);

            lblSubtitle = new Label
            {
                Text = $"Мастер установки • Версия {AppVersion}",
                Font = new Font("Segoe UI", 9.2f, FontStyle.Regular),
                ForeColor = Color.FromArgb(167, 139, 250),
                AutoSize = true,
                UseMnemonic = false,
                Location = new Point(90, 48)
            };
            headerPanel.Controls.Add(lblSubtitle);

            cmbLang = new ComboBox
            {
                Location = new Point(504, 16),
                Size = new Size(150, 24),
                DropDownStyle = ComboBoxStyle.DropDownList,
                BackColor = Color.FromArgb(30, 24, 56),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            cmbLang.Items.AddRange(new object[] { "ru • Русский", "en • English", "de • Deutsch", "fr • Français", "zh • 简体中文", "ko • 한국어", "ja • 日本語", "es • Español", "it • Italiano", "pt • Português", "hi • हिन्दी" });
            cmbLang.SelectedIndexChanged += (s, e) =>
            {
                string code = (cmbLang.SelectedItem?.ToString() ?? "ru").Split(' ')[0];
                ApplyLanguage(code);
            };
            headerPanel.Controls.Add(cmbLang);

            cmbTheme = new ComboBox
            {
                Location = new Point(662, 16),
                Size = new Size(156, 24),
                DropDownStyle = ComboBoxStyle.DropDownList,
                BackColor = Color.FromArgb(30, 24, 56),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            cmbTheme.Items.AddRange(new object[] { "MIDNIGHT", "NIGHT", "DARK", "DAY", "FANTASY", "CYBERPUNK", "WARHAMMER 40K", "ELEMENTAL", "STORM" });
            cmbTheme.SelectedIndex = 0;
            cmbTheme.SelectedIndexChanged += (s, e) => ApplyTheme(cmbTheme.SelectedItem?.ToString() ?? "MIDNIGHT");
            headerPanel.Controls.Add(cmbTheme);

            cmbAccent = new ComboBox
            {
                Location = new Point(504, 46),
                Size = new Size(314, 24),
                DropDownStyle = ComboBoxStyle.DropDownList,
                BackColor = Color.FromArgb(30, 24, 56),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            cmbAccent.Items.AddRange(new object[]
            {
                "Violet (#8B5CF6)", "Cyan (#06B6D4)", "Electric Blue (#3B82F6)", "Royal Indigo (#6366F1)",
                "Teal Mint (#14B8A6)", "Emerald Green (#10B981)", "Neon Lime (#84CC16)", "Amber Gold (#F59E0B)",
                "Solar Orange (#F97316)", "Crimson Red (#EF4444)", "Rose Pink (#F43F5E)", "Magenta Fuchsia (#EC4899)",
                "Platinum Silver (#E2E8F0)"
            });
            cmbAccent.SelectedIndex = 0;
            cmbAccent.SelectedIndexChanged += (s, e) => ApplyAccent(cmbAccent.SelectedIndex);
            headerPanel.Controls.Add(cmbAccent);
            this.Controls.Add(headerPanel);

            bodyPanel = new Panel
            {
                Location = new Point(22, 102),
                Size = new Size(796, 400),
                BackColor = Color.Transparent
            };

            lblModeTitle = new Label { Text = "Режим установки:", Font = new Font("Segoe UI", 9.8f, FontStyle.Bold), ForeColor = Color.FromArgb(226, 232, 240), Location = new Point(0, 0), UseMnemonic = false, AutoSize = true };
            bodyPanel.Controls.Add(lblModeTitle);

            rbStandard = new RadioButton { Text = $"📦 Стандартная установка в C:\\Program Files\\{AppFolderName}", Checked = true, Location = new Point(8, 24), UseMnemonic = false, AutoSize = true, ForeColor = Color.White };
            rbStandard.CheckedChanged += Mode_CheckedChanged;
            bodyPanel.Controls.Add(rbStandard);

            rbPortable = new RadioButton { Text = "⚡ Портативная установка (Portable Mode - папка data/ и .portable)", Checked = false, Location = new Point(8, 49), UseMnemonic = false, AutoSize = true, ForeColor = Color.White };
            rbPortable.CheckedChanged += Mode_CheckedChanged;
            bodyPanel.Controls.Add(rbPortable);

            lblPathTitle = new Label { Text = "Папка назначения:", Font = new Font("Segoe UI", 9.8f, FontStyle.Bold), ForeColor = Color.FromArgb(226, 232, 240), Location = new Point(0, 82), UseMnemonic = false, AutoSize = true };
            bodyPanel.Controls.Add(lblPathTitle);

            txtInstallPath = new TextBox
            {
                Text = GetDefaultStandardPath(detectedInstallLocation),
                Location = new Point(4, 106),
                Size = new Size(656, 28),
                BackColor = Color.FromArgb(22, 18, 42),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 10f)
            };
            bodyPanel.Controls.Add(txtInstallPath);

            btnBrowse = new VolumetricButton { Text = "📂 Обзор...", Location = new Point(668, 103), Size = new Size(124, 32), ForeColor = Color.White };
            btnBrowse.Click += BtnBrowse_Click;
            bodyPanel.Controls.Add(btnBrowse);

            lblDropHint = new Label { Text = "✨ Перетащите любую папку из Проводника Windows прямо в это окно (UAC UIPI активен)", Font = new Font("Segoe UI", 8.6f, FontStyle.Italic), ForeColor = Color.FromArgb(56, 189, 248), Location = new Point(4, 136), UseMnemonic = false, AutoSize = true };
            bodyPanel.Controls.Add(lblDropHint);

            lblOptionsTitle = new Label { Text = "Параметры интеграции:", Font = new Font("Segoe UI", 9.8f, FontStyle.Bold), ForeColor = Color.FromArgb(226, 232, 240), Location = new Point(0, 162), UseMnemonic = false, AutoSize = true };
            bodyPanel.Controls.Add(lblOptionsTitle);

            chkDesktop = new StormCheckBox { Checked = true, Location = new Point(8, 186), Size = new Size(780, 22), ForeColor = Color.White };
            chkStartMenu = new StormCheckBox { Checked = true, Location = new Point(8, 210), Size = new Size(780, 22), ForeColor = Color.White };
            chkAssociate = new StormCheckBox { Checked = true, Location = new Point(8, 234), Size = new Size(780, 22), ForeColor = Color.FromArgb(34, 211, 238) };
            chkFirewall = new StormCheckBox { Checked = true, Location = new Point(8, 258), Size = new Size(780, 22), ForeColor = Color.FromArgb(56, 189, 248) };
            chkInstallCert = new StormCheckBox { Checked = true, Location = new Point(8, 282), Size = new Size(780, 22), ForeColor = Color.FromArgb(52, 211, 153) };
            chkRunAfter = new StormCheckBox { Checked = true, Location = new Point(8, 306), Size = new Size(780, 22), ForeColor = Color.FromArgb(250, 204, 21) };
            bodyPanel.Controls.AddRange(new Control[] { chkDesktop, chkStartMenu, chkAssociate, chkFirewall, chkInstallCert, chkRunAfter });

            progressBar = new ProgressBar { Location = new Point(4, 336), Size = new Size(788, 14), Style = ProgressBarStyle.Continuous, Value = 0, Visible = false };
            bodyPanel.Controls.Add(progressBar);

            lblStatus = new Label { Text = "", Location = new Point(4, 355), Size = new Size(788, 22), Font = new Font("Segoe UI", 9f, FontStyle.Bold), ForeColor = Color.FromArgb(52, 211, 153), UseMnemonic = false, Visible = false };
            bodyPanel.Controls.Add(lblStatus);
            this.Controls.Add(bodyPanel);

            bottomPanel = new Panel { Dock = DockStyle.Bottom, Height = 64, BackColor = Color.FromArgb(20, 16, 38) };
            btnCancel = new VolumetricButton { Text = "✖ Отмена", Location = new Point(516, 13), Size = new Size(130, 38), ForeColor = Color.White };
            btnCancel.Click += (s, e) => this.Close();
            bottomPanel.Controls.Add(btnCancel);

            btnInstall = new VolumetricButton { Text = "⚡ Установить", Location = new Point(658, 13), Size = new Size(160, 38), IsPrimary = true, ForeColor = Color.White, Font = new Font("Segoe UI", 9.8f, FontStyle.Bold) };
            btnInstall.Click += BtnInstall_Click;
            bottomPanel.Controls.Add(btnInstall);
            this.Controls.Add(bottomPanel);
        }

        private void DetectAndApplyDefaultLanguage()
        {
            string osLang = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName.ToLowerInvariant();
            string[] codes = { "ru", "en", "de", "fr", "zh", "ko", "ja", "es", "it", "pt", "hi" };
            int idx = Array.IndexOf(codes, osLang);
            if (idx < 0) idx = 0;
            cmbLang.SelectedIndex = idx;
            ApplyLanguage(codes[idx]);
        }

        private void ApplyLanguage(string code)
        {
            currentLang = L10n.ContainsKey(code) ? code : "ru";
            var t = L10n[currentLang];
            lblSubtitle.Text = t[0];
            lblModeTitle.Text = t[1];
            rbStandard.Text = t[2];
            rbPortable.Text = t[3];
            lblPathTitle.Text = t[4];
            btnBrowse.Text = t[5];
            lblDropHint.Text = t[6];
            lblOptionsTitle.Text = t[7];
            chkDesktop.Text = t[8];
            chkStartMenu.Text = t[9];
            chkAssociate.Text = t[10];
            chkFirewall.Text = t[11];
            chkInstallCert.Text = t[12];
            chkRunAfter.Text = t[13];
            btnCancel.Text = t[14];
            btnInstall.Text = t[15];
            btnBrowse.Invalidate(); btnCancel.Invalidate(); btnInstall.Invalidate();
        }

        private void ApplyTheme(string theme)
        {
            isDayTheme = string.Equals(theme, "DAY", StringComparison.OrdinalIgnoreCase);
            (Color bg, Color hdr, Color fg, Color inputBg) = theme switch
            {
                "NIGHT" => (Color.FromArgb(0, 0, 0), Color.FromArgb(6, 6, 9), Color.White, Color.FromArgb(14, 14, 20)),
                "DARK" => (Color.FromArgb(17, 19, 24), Color.FromArgb(24, 28, 36), Color.White, Color.FromArgb(30, 35, 45)),
                "DAY" => (Color.FromArgb(241, 245, 249), Color.FromArgb(226, 232, 240), Color.FromArgb(15, 23, 42), Color.White),
                "FANTASY" => (Color.FromArgb(14, 19, 36), Color.FromArgb(22, 30, 56), Color.FromArgb(254, 249, 195), Color.FromArgb(22, 30, 56)),
                "CYBERPUNK" => (Color.FromArgb(11, 10, 16), Color.FromArgb(22, 16, 34), Color.FromArgb(252, 238, 9), Color.FromArgb(24, 18, 38)),
                "WARHAMMER 40K" => (Color.FromArgb(12, 10, 8), Color.FromArgb(26, 19, 15), Color.FromArgb(254, 240, 138), Color.FromArgb(26, 19, 15)),
                "ELEMENTAL" => (Color.FromArgb(9, 19, 24), Color.FromArgb(14, 30, 38), Color.White, Color.FromArgb(14, 30, 38)),
                "STORM" => (Color.FromArgb(7, 5, 16), Color.FromArgb(16, 11, 36), Color.White, Color.FromArgb(18, 13, 40)),
                _ => (Color.FromArgb(13, 11, 24), Color.FromArgb(20, 16, 38), Color.White, Color.FromArgb(24, 20, 44))
            };
            this.BackColor = bg; headerPanel.BackColor = hdr; bottomPanel.BackColor = hdr;
            lblTitle.ForeColor = fg; lblModeTitle.ForeColor = fg; lblPathTitle.ForeColor = fg; lblOptionsTitle.ForeColor = fg;
            rbStandard.ForeColor = fg; rbPortable.ForeColor = fg; chkDesktop.ForeColor = fg; chkStartMenu.ForeColor = fg;
            txtInstallPath.BackColor = inputBg; txtInstallPath.ForeColor = fg;
            Color cbBg = isDayTheme ? Color.White : Color.FromArgb(28, 24, 48);
            cmbLang.BackColor = cbBg; cmbTheme.BackColor = cbBg; cmbAccent.BackColor = cbBg;
            cmbLang.ForeColor = fg; cmbTheme.ForeColor = fg; cmbAccent.ForeColor = fg;
            foreach (var cb in new[] { chkDesktop, chkStartMenu, chkAssociate, chkFirewall, chkInstallCert, chkRunAfter })
            {
                cb.IsDayTheme = isDayTheme;
                cb.Invalidate();
            }
            headerPanel.Invalidate(); btnBrowse.Invalidate(); btnCancel.Invalidate(); btnInstall.Invalidate();
        }

        private void ApplyAccent(int index)
        {
            Color[] accents =
            {
                Color.FromArgb(139, 92, 246), Color.FromArgb(6, 182, 212), Color.FromArgb(59, 130, 246),
                Color.FromArgb(99, 102, 241), Color.FromArgb(20, 184, 166), Color.FromArgb(16, 185, 129),
                Color.FromArgb(132, 204, 22), Color.FromArgb(245, 158, 11), Color.FromArgb(249, 115, 22),
                Color.FromArgb(239, 68, 68), Color.FromArgb(244, 63, 94), Color.FromArgb(236, 72, 153),
                Color.FromArgb(148, 163, 184)
            };
            currentAccent = accents[Math.Clamp(index, 0, accents.Length - 1)];
            btnInstall.PrimaryColor = currentAccent;
            lblSubtitle.ForeColor = currentAccent;
            foreach (var cb in new[] { chkDesktop, chkStartMenu, chkAssociate, chkFirewall, chkInstallCert, chkRunAfter })
            {
                cb.AccentColor = currentAccent;
                cb.Invalidate();
            }
            headerPanel.Invalidate(); btnInstall.Invalidate();
        }

        private void Mode_CheckedChanged(object? sender, EventArgs e)
        {
            if (isInstalling) return;
            if (rbPortable.Checked)
            {
                txtInstallPath.Text = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, $"{AppFolderName} PORTABLE");
                chkDesktop.Checked = false; chkStartMenu.Checked = false; chkAssociate.Checked = false;
            }
            else
            {
                txtInstallPath.Text = GetDefaultStandardPath(detectedInstallLocation);
                chkDesktop.Checked = true; chkStartMenu.Checked = true; chkAssociate.Checked = true;
            }
        }

        private void BtnBrowse_Click(object? sender, EventArgs e)
        {
            if (isInstalling) return;
            using var fbd = new FolderBrowserDialog { Description = $"{AppDisplayName} {AppVersion}", UseDescriptionForTitle = true };
            if (fbd.ShowDialog() == DialogResult.OK)
                txtInstallPath.Text = Path.Combine(fbd.SelectedPath, AppFolderName);
        }

        private async void BtnInstall_Click(object? sender, EventArgs e)
        {
            if (isInstalling) return;
            isInstalling = true;
            btnInstall.Enabled = false;
            progressBar.Visible = true;
            lblStatus.Visible = true;

            try
            {
                string targetDir = txtInstallPath.Text.Trim();
                if (string.IsNullOrEmpty(targetDir)) targetDir = GetDefaultStandardPath(detectedInstallLocation);
                Directory.CreateDirectory(targetDir);

                lblStatus.Text = "Остановка запущенных процессов...";
                progressBar.Value = 10;
                await Task.Delay(80);
                foreach (var pName in new[] { "STORM READER", "storm_reader" })
                {
                    foreach (var p in Process.GetProcessesByName(pName))
                    {
                        try { p.Kill(); p.WaitForExit(1500); } catch { }
                    }
                }

                string targetExe = Path.Combine(targetDir, ExeName);
                string targetCer = Path.Combine(targetDir, "STORM_SERTIFICATE.cer");

                if (chkInstallCert.Checked)
                {
                    lblStatus.Text = "Регистрация единого сертификата STORM SERTIFICATE (SIGNATURE)...";
                    progressBar.Value = 25;
                    ExtractResource("STORM_SERTIFICATE.cer", targetCer);
                    if (File.Exists(targetCer))
                    {
                        try
                        {
                            using var cert = new X509Certificate2(targetCer);
                            using var store = new X509Store(StoreName.Root, StoreLocation.LocalMachine);
                            store.Open(OpenFlags.ReadWrite);
                            store.Add(cert);
                        }
                        catch { }
                    }
                }

                lblStatus.Text = $"Распаковка файлов {AppDisplayName}...";
                progressBar.Value = 40;
                await Task.Run(() =>
                {
                    var asm = Assembly.GetExecutingAssembly();
                    string root = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                    foreach (var name in asm.GetManifestResourceNames())
                    {
                        if (!name.EndsWith("Payload.zip", StringComparison.OrdinalIgnoreCase)) continue;
                        using var s = asm.GetManifestResourceStream(name);
                        if (s == null) continue;
                        using var zip = new ZipArchive(s, ZipArchiveMode.Read);
                        int total = Math.Max(1, zip.Entries.Count);
                        int done = 0;
                        foreach (var entry in zip.Entries)
                        {
                            string outPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                            if (!outPath.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                            if (string.IsNullOrEmpty(entry.Name)) { Directory.CreateDirectory(outPath); continue; }
                            string? dir = Path.GetDirectoryName(outPath);
                            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                            try { entry.ExtractToFile(outPath, overwrite: true); }
                            catch (IOException)
                            {
                                try { File.Move(outPath, outPath + ".old_storm", overwrite: true); entry.ExtractToFile(outPath, overwrite: true); } catch { }
                            }
                            done++;
                            int pct = 40 + (int)((float)done / total * 45);
                            this.Invoke(new Action(() => progressBar.Value = Math.Min(85, pct)));
                        }
                    }
                });

                string targetIco = Path.Combine(targetDir, "assets", "AppIcon.ico");
                if (!File.Exists(targetIco)) targetIco = Path.Combine(targetDir, "AppIcon.ico");

                if (rbPortable.Checked)
                {
                    File.WriteAllText(Path.Combine(targetDir, ".portable"), "STORM READER PORTABLE MODE\n");
                    Directory.CreateDirectory(Path.Combine(targetDir, "data"));
                }
                try { DeleteFileW(targetExe + ":Zone.Identifier"); } catch { }

                lblStatus.Text = "Создание ярлыков и регистрация в Windows...";
                progressBar.Value = 90;
                if (chkDesktop.Checked)
                {
                    string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                    CreateShortcut(Path.Combine(desktop, $"{AppDisplayName}.lnk"), targetExe, targetIco, AppDisplayName);
                }
                if (chkStartMenu.Checked)
                {
                    string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                    string startDir = Path.Combine(programs, AppFolderName);
                    Directory.CreateDirectory(startDir);
                    CreateShortcut(Path.Combine(programs, $"{AppDisplayName}.lnk"), targetExe, targetIco, AppDisplayName);
                    CreateShortcut(Path.Combine(startDir, $"{AppDisplayName}.lnk"), targetExe, targetIco, AppDisplayName);
                }
                if (!rbPortable.Checked)
                {
                    using var key = Registry.CurrentUser.CreateSubKey(UninstallSubKey);
                    key?.SetValue("DisplayName", $"{AppDisplayName} {AppVersion}");
                    key?.SetValue("DisplayVersion", AppVersion);
                    key?.SetValue("Publisher", "STORM TEAM");
                    key?.SetValue("DisplayIcon", File.Exists(targetIco) ? $"{targetIco},0" : $"{targetExe},0");
                    key?.SetValue("InstallLocation", targetDir);
                    key?.SetValue("UninstallString", $"cmd.exe /c rmdir /s /q \"{targetDir}\"");
                }
                if (chkAssociate.Checked)
                {
                    RegisterBookAssociations(targetExe, targetIco);
                }

                if (chkFirewall.Checked)
                {
                    lblStatus.Text = "Настройка правил Брандмауэра Windows (Inbound & Outbound)...";
                    progressBar.Value = 95;
                    AddFirewallRules(targetExe, AppDisplayName);
                }

                SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, IntPtr.Zero, IntPtr.Zero);
                progressBar.Value = 100;
                lblStatus.ForeColor = isDayTheme ? Color.FromArgb(4, 120, 87) : Color.FromArgb(52, 211, 153);
                lblStatus.Text = $"{AppDisplayName} успешно установлен!";
                btnInstall.Text = "✓ Готово";
                btnInstall.Enabled = true;
                btnCancel.Text = "Закрыть";

                if (chkRunAfter.Checked && File.Exists(targetExe))
                {
                    Process.Start(new ProcessStartInfo { FileName = "explorer.exe", Arguments = $"\"{targetExe}\"", UseShellExecute = true });
                    await Task.Delay(400);
                    this.Close();
                }
            }
            catch (Exception ex)
            {
                lblStatus.ForeColor = Color.FromArgb(239, 68, 68);
                lblStatus.Text = $"Ошибка: {ex.Message}";
                btnInstall.Enabled = true;
                isInstalling = false;
            }
        }

        private static void RegisterBookAssociations(string targetExe, string targetIco)
        {
            string iconVal = File.Exists(targetIco) ? $"{targetIco},0" : $"{targetExe},0";
            string cmdVal = $"\"{targetExe}\" \"%1\"";
            string progId = "STORM.READER.Book";
            try
            {
                using (var pk = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{progId}"))
                    pk?.SetValue("", "STORM READER E-Book");
                using (var ik = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{progId}\DefaultIcon"))
                    ik?.SetValue("", iconVal);
                using (var ck = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{progId}\shell\open\command"))
                    ck?.SetValue("", cmdVal);
                foreach (var ext in new[] { ".epub", ".fb2", ".pdf", ".djvu", ".mobi", ".azw3", ".cbz" })
                {
                    using var ek = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{ext}");
                    ek?.SetValue("", progId);
                    using var ow = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{ext}\OpenWithProgids");
                    ow?.SetValue(progId, "");
                }
            }
            catch { }
        }

        private static void AddFirewallRules(string exePath, string name)
        {
            foreach (var dir in new[] { "in", "out" })
            {
                try
                {
                    var psi = new ProcessStartInfo
                    {
                        FileName = "netsh",
                        Arguments = $"advfirewall firewall add rule name=\"{name} ({dir})\" dir={dir} action=allow program=\"{exePath}\" enable=yes",
                        UseShellExecute = false,
                        CreateNoWindow = true
                    };
                    using var p = Process.Start(psi);
                    p?.WaitForExit(4000);
                }
                catch { }
            }
        }

        private static void ExtractResource(string resName, string targetPath)
        {
            try
            {
                var asm = Assembly.GetExecutingAssembly();
                foreach (var n in asm.GetManifestResourceNames())
                {
                    if (n.EndsWith(resName, StringComparison.OrdinalIgnoreCase))
                    {
                        using var s = asm.GetManifestResourceStream(n);
                        if (s != null)
                        {
                            using var fs = File.Create(targetPath);
                            s.CopyTo(fs);
                        }
                        return;
                    }
                }
            }
            catch { }
        }

        private static void CreateShortcut(string lnkPath, string targetExe, string iconPath, string desc)
        {
            try
            {
                Type? shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null) return;
                dynamic shell = Activator.CreateInstance(shellType)!;
                dynamic sc = shell.CreateShortcut(lnkPath);
                sc.TargetPath = targetExe;
                sc.WorkingDirectory = Path.GetDirectoryName(targetExe) ?? "";
                sc.IconLocation = File.Exists(iconPath) ? $"{iconPath},0" : $"{targetExe},0";
                sc.Description = desc;
                sc.Save();
            }
            catch { }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
            Application.Run(new InstallerForm());
        }
    }
}
