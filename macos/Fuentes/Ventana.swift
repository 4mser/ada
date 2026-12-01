import AppKit
import SwiftUI
import SwiftTerm

typealias Color = SwiftUI.Color
import WebKit

// MARK: - Registro de ventanas propias

@MainActor
final class Ventanero {
    static let compartido = Ventanero()

    private(set) var ventanas: [UUID: VentanaTerminal] = [:]
    private var contador = 0
    private var procesosPorShell: [pid_t: [String]] = [:]
    private var leyendoProcesos = false

    /// Lleva las terminales de ADA que están en `origen` a `destino`, en la misma posición relativa
    /// (y del mismo tamaño si caben), para que todo ADA cambie de monitor junto.
    func mudar(de origen: NSScreen, a destino: NSScreen) {
        let a = origen.visibleFrame, b = destino.visibleFrame
        for v in ventanas.values where v.isVisible || v.isMiniaturized {
            let f = v.frame
            guard origen.frame.contains(NSPoint(x: f.midX, y: f.midY)) else { continue }
            let w = min(f.width, b.width - 20), h = min(f.height, b.height - 20)
            let rx = a.width > f.width ? (f.minX - a.minX) / (a.width - f.width) : 0.5
            let ry = a.height > f.height ? (f.minY - a.minY) / (a.height - f.height) : 0.5
            let x = b.minX + max(0, min(1, rx)) * (b.width - w)
            let y = b.minY + max(0, min(1, ry)) * (b.height - h)
            v.setFrame(NSRect(x: x, y: y, width: w, height: h), display: true, animate: true)
        }
    }

    func arrancar() {
        Timer.scheduledTimer(withTimeInterval: 1.0 / 15, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.seguirCursor() }
        }
    }

    @discardableResult
    func abrir(_ p: Proyecto, orden: String? = nil, carpeta: String? = nil, marco: CGRect? = nil) -> VentanaTerminal {
        contador += 1
        let v = VentanaTerminal(proyecto: p, numero: contador, orden: orden ?? p.orden, carpeta: carpeta ?? p.ruta)
        ventanas[v.uid] = v
        if let marco {
            v.setFrame(aCocoa(marco), display: false)
        } else {
            let area = aCocoa(Estado.compartido.areaDisponible())
            let w = min(1040, area.width * 0.7), h = min(680, area.height * 0.8)
            let paso = CGFloat((contador - 1) % 6) * 28
            v.setFrame(NSRect(x: area.midX - w / 2 + paso, y: area.midY - h / 2 - paso, width: w, height: h), display: false)
        }
        v.presentar()
        NSApp.activate()
        return v
    }

    func cerrada(_ v: VentanaTerminal) {
        ventanas[v.uid] = nil
        Estado.compartido.sondear()
    }

    func ventana(_ id: UUID?) -> VentanaTerminal? { id.flatMap { ventanas[$0] } }

    var activa: VentanaTerminal? {
        guard NSApp.isActive else { return nil }
        return NSApp.keyWindow as? VentanaTerminal ?? NSApp.mainWindow as? VentanaTerminal
    }

    /// Sesiones de las ventanas propias, con la misma forma que las de Terminal.app.
    func sesiones() -> [Sesion] {
        let orden = NSApp.orderedWindows.compactMap { $0 as? VentanaTerminal }
        return ventanas.values.sorted { $0.numero < $1.numero }.map { v in
            var s = Sesion(tty: String(format: "~ada%04d", v.numero), ventana: v.windowNumber, pestana: 1,
                           tituloCrudo: v.tituloCrudo, perfil: "", procesos: procesosPorShell[v.pidShell] ?? ["zsh"],
                           marco: aGlobal(v.frame), minimizada: v.isMiniaturized, seleccionada: true,
                           z: orden.firstIndex(of: v) ?? 99)
            s.propia = v.uid
            s.proyectoPropio = v.proyecto.id
            return s
        }
    }

    /// Lee qué corre dentro de cada shell propio (para saber si Claude está vivo).
    func leerProcesos(_ listo: @escaping () -> Void) {
        let shells = Set(ventanas.values.map(\.pidShell).filter { $0 > 0 })
        guard !shells.isEmpty, !leyendoProcesos else { listo(); return }
        leyendoProcesos = true
        DispatchQueue.global(qos: .utility).async {
            // Antes se lanzaba /bin/ps cada 1,2 s; ahora la tabla se lee directo del kernel (sin procesos nuevos).
            let hijos = Procesos.hijos()
            var res: [pid_t: [String]] = [:]
            for s in shells {
                var nombres = ["zsh"], cola = [s], vistos = 0
                while let x = cola.first, vistos < 200 {
                    cola.removeFirst(); vistos += 1
                    for pid in hijos[x] ?? [] { nombres.append(Procesos.nombre(pid)); cola.append(pid) }
                }
                res[s] = nombres
            }
            DispatchQueue.main.async {
                self.procesosPorShell = res
                self.leyendoProcesos = false
                listo()
            }
        }
    }

    /// Los ojos de las mascotas siguen al cursor.
    private func seguirCursor() {
        let raton = NSEvent.mouseLocation
        for v in ventanas.values where v.isVisible && v.occlusionState.contains(.visible) {
            v.mirar(hacia: raton)
        }
    }

    func animar(_ v: VentanaTerminal, a destino: CGRect) {
        v.animarMarco(aCocoa(destino))
    }
}

// MARK: - Tabla de procesos sin lanzar ps

enum Procesos {
    /// pid → hijos, en el mismo orden en que los listaba ps (por terminal y luego por pid).
    static func hijos() -> [pid_t: [pid_t]] {
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0]
        var tam = 0
        guard sysctl(&mib, 4, nil, &tam, nil, 0) == 0 else { return [:] }
        tam += tam / 8   // margen por procesos que nazcan entre las dos llamadas
        var lista = [kinfo_proc](repeating: kinfo_proc(), count: tam / MemoryLayout<kinfo_proc>.stride)
        guard sysctl(&mib, 4, &lista, &tam, nil, 0) == 0 else { return [:] }
        var res: [pid_t: [(dev_t, pid_t)]] = [:]
        for k in lista.prefix(tam / MemoryLayout<kinfo_proc>.stride) {
            res[k.kp_eproc.e_ppid, default: []].append((k.kp_eproc.e_tdev, k.kp_proc.p_pid))
        }
        return res.mapValues { $0.sorted { ($0.0, $0.1) < ($1.0, $1.1) }.map(\.1) }
    }

    /// Lo mismo que mostraba `ps -o comm=` pasado por lastPathComponent: el nombre con que se lanzó
    /// (argv[0]), y si no se puede leer, el nombre corto del kernel.
    static func nombre(_ pid: pid_t) -> String {
        var mib: [Int32] = [CTL_KERN, KERN_PROCARGS2, pid]
        var tam = 0
        if sysctl(&mib, 3, nil, &tam, nil, 0) == 0, tam > 4 {
            var buf = [UInt8](repeating: 0, count: tam)
            // argc = 0 (sin argv): se salta, como ps, al nombre del ejecutable.
            if sysctl(&mib, 3, &buf, &tam, nil, 0) == 0, tam > 4, buf.withUnsafeBytes({ $0.load(as: Int32.self) }) > 0 {
                var i = 4                                   // argc
                while i < tam && buf[i] != 0 { i += 1 }    // ruta del ejecutable
                while i < tam && buf[i] == 0 { i += 1 }    // relleno
                let ini = i
                while i < tam && buf[i] != 0 { i += 1 }    // argv[0]
                if i > ini { return (String(decoding: buf[ini..<i], as: UTF8.self) as NSString).lastPathComponent }
            }
        }
        // Procesos ajenos (root): ps muestra el nombre del ejecutable completo. Si ya no hay nada que leer
        // es un zombi, que ps muestra como <defunct>.
        var ruta = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
        if proc_pidpath(pid, &ruta, UInt32(ruta.count)) > 0 { return (String(cString: ruta) as NSString).lastPathComponent }
        var nom = [CChar](repeating: 0, count: 2 * Int(MAXCOMLEN) + 1)
        return proc_name(pid, &nom, UInt32(nom.count)) > 0 ? String(cString: nom) : "<defunct>"
    }
}

// MARK: - Modelo observable de la cabecera

@MainActor
final class ModeloVentana: ObservableObject {
    @Published var proyecto: Proyecto
    @Published var titulo = "Claude Code"
    @Published var estado: EstadoSesion = .terminal
    @Published var numero: Int?
    @Published var activa = false
    weak var ventana: VentanaTerminal?

    init(proyecto: Proyecto) { self.proyecto = proyecto }
}

// MARK: - Terminal con soltar archivos y tamaño congelable

final class Termino: LocalProcessTerminalView {
    var congelado = false
    private var pendiente: NSSize?

    override init(frame: CGRect) {
        super.init(frame: frame)
        registerForDraggedTypes([.fileURL])
    }
    required init?(coder: NSCoder) { fatalError() }

    /// Mientras el celular mira esta sesión, la terminal toma el ancho del celular (el texto se reacomoda allá).
    var celular = false

    override func setFrameSize(_ s: NSSize) {
        if congelado || celular { pendiente = s; return }
        super.setFrameSize(s)
    }

    func descongelar() {
        congelado = false
        if !celular, let p = pendiente { pendiente = nil; super.setFrameSize(p) }
    }

    /// Vuelve al tamaño de la ventana del Mac.
    func soltarCelular() {
        celular = false
        let p = pendiente ?? frame.size
        pendiente = nil
        super.setFrameSize(p)
    }

    override func draggingEntered(_ s: NSDraggingInfo) -> NSDragOperation {
        s.draggingPasteboard.canReadObject(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) ? .copy : []
    }

    override func performDragOperation(_ s: NSDraggingInfo) -> Bool {
        guard let urls = s.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL],
              !urls.isEmpty else { return false }
        escribir(urls.map { escaparRuta($0.path) }.joined(separator: " ") + " ")
        window?.makeFirstResponder(self)
        return true
    }

    /// Escribe texto como si se pegara (respeta el modo de pegado de Claude Code).
    func escribir(_ texto: String) {
        let pb = NSPasteboard.general
        let previo = pb.string(forType: .string)
        pb.clearContents()
        pb.setString(texto, forType: .string)
        paste(self)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            pb.clearContents()
            if let previo { pb.setString(previo, forType: .string) }
        }
    }
}

// MARK: - Emblema: reproduce la mascota grabada según el estado de la sesión

/// Mismo uso que antes (aplicar, mirar, pausar), pero sin WebKit: reproduce los mini bucles grabados
/// con Core Animation. Mientras la grabación no existe (la primera vez de cada mascota), muestra el emblema en vivo.
final class Emblema: NSView {
    private let capas = [CALayer(), CALayer()]
    private var cara = 0
    private var vivo: EmblemaVivo?
    private var clave: ClaveEmblema?
    private var grabacion: Grabacion?
    private var estado = ""
    private var clipActual: Clip?
    private var turno = 0          // invalida el paso de sorpresa → feliz si cambia algo antes
    private var pausada = false

    init() {
        super.init(frame: .zero)
        wantsLayer = true
        layer?.masksToBounds = false
        for c in capas {
            c.contentsGravity = .resizeAspect
            c.opacity = 0
            c.actions = ["contents": NSNull()]
            layer?.addSublayer(c)
        }
    }
    required init?(coder: NSCoder) { fatalError() }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    override func layout() {
        super.layout()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        for c in capas { c.frame = bounds; c.contentsScale = window?.backingScaleFactor ?? 2 }
        CATransaction.commit()
        vivo?.frame = bounds
    }

    func aplicar(proyecto p: Proyecto, estado nuevo: String) {
        let e = p.emblemaEfectivo
        let k = ClaveEmblema(tipo: e.hasPrefix("logo:") ? "logo" : e,
                             color: p.color, logo: e.hasPrefix("logo:") ? String(e.dropFirst(5)) : "")
        let antes = estado
        estado = nuevo
        if k != clave {
            clave = k
            grabacion = nil
            clipActual = nil
            ponerVivo(p)
            Grabados.compartido.pedir(k) { [weak self] g in
                guard let self, self.clave == k else { return }
                self.grabacion = g
                self.vivo?.removeFromSuperview()
                self.vivo = nil
                self.reproducir(self.clipPara(self.estado), fundido: 0.35)
            }
            return
        }
        guard let _ = grabacion else { vivo?.aplicar(proyecto: p, estado: nuevo); return }
        if nuevo == antes { return }
        if antes == "trabajando" && nuevo == "esperando" {
            reproducir(.sorpresa, fundido: 0.3)
        } else {
            reproducir(clipPara(nuevo), fundido: 0.6)
        }
    }

    private func clipPara(_ e: String) -> Clip {
        switch e {
        case "trabajando": return .trabajando
        case "durmiendo": return .durmiendo
        default: return .esperando
        }
    }

    private func ponerVivo(_ p: Proyecto) {
        for c in capas { c.removeAllAnimations(); c.opacity = 0 }
        if vivo == nil {
            let v = EmblemaVivo()
            v.frame = bounds
            addSubview(v)
            vivo = v
        }
        vivo?.aplicar(proyecto: p, estado: estado)
    }

    /// Cambia de mini bucle con un fundido cruzado. La sorpresa se reproduce una vez y pasa a feliz.
    private func reproducir(_ clip: Clip, fundido: Double) {
        guard let g = grabacion else { return }
        let cuadros = g.clip(clip)
        guard !cuadros.isEmpty else { return }
        turno += 1
        let miTurno = turno
        let duracion = Double(cuadros.count) / Grabacion.fps / g.velocidad(clip)
        let a = CAKeyframeAnimation(keyPath: "contents")
        a.values = cuadros
        a.calculationMode = .discrete
        a.duration = duracion
        // Solo la sorpresa (si existe para esta mascota) se reproduce una vez; el resto se repite sin fin.
        if !(clip == .sorpresa && g.cuadros[.sorpresa] != nil) {
            a.repeatCount = .infinity
        } else {
            a.repeatCount = 1
            a.fillMode = .forwards
            a.isRemovedOnCompletion = false
        }
        // Sin fundido (encadenar) se reemplaza en la misma capa; con fundido se cruza con la otra.
        if fundido == 0 { cara = 1 - cara }
        let entra = capas[1 - cara], sale = capas[cara]
        cara = 1 - cara
        clipActual = clip
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        if a.repeatCount == 1 {
            // La sorpresa termina justo antes del cuadro 0 del bucle feliz: se encadena sin fundido.
            CATransaction.setCompletionBlock { [weak self] in
                guard let self, self.turno == miTurno else { return }
                let sigue = self.clipPara(self.estado)
                self.reproducir(sigue, fundido: sigue == .esperando ? 0 : 0.6)
            }
        }
        entra.removeAllAnimations()
        entra.contents = cuadros[0]
        entra.add(a, forKey: "cuadros")
        CATransaction.commit()
        CATransaction.begin()
        CATransaction.setAnimationDuration(fundido)
        CATransaction.setAnimationTimingFunction(CAMediaTimingFunction(name: .easeInEaseOut))
        entra.opacity = 1
        sale.opacity = 0
        CATransaction.commit()
        if pausada { congelar(true) }
    }

    func mirar(_ x: Double, _ y: Double) { vivo?.mirar(x, y) }

    /// Ventana tapada: se congelan las animaciones (y la mascota en vivo, si aún no hay grabación).
    func pausar(_ b: Bool) {
        vivo?.pausar(b)
        guard b != pausada else { return }
        pausada = b
        congelar(b)
    }

    private func congelar(_ b: Bool) {
        for l in capas { congelar(l, b) }
    }

    private func congelar(_ l: CALayer, _ b: Bool) {
        if b {
            let t = l.convertTime(CACurrentMediaTime(), from: nil)
            l.speed = 0
            l.timeOffset = t
        } else {
            let t = l.timeOffset
            l.speed = 1
            l.timeOffset = 0
            l.beginTime = 0
            l.beginTime = l.convertTime(CACurrentMediaTime(), from: nil) - t
        }
    }
}

// MARK: - Emblema en vivo (WebKit): solo mientras se graba la primera vez

final class EmblemaVivo: WKWebView, WKNavigationDelegate {
    private var cargado = false
    private var pendiente: String?
    private var ultimaMira: (Double, Double) = (9, 9)

    init() {
        let c = WKWebViewConfiguration()
        super.init(frame: .zero, configuration: c)
        setValue(false, forKey: "drawsBackground")
        navigationDelegate = self
        if let dir = Bundle.main.resourceURL?.appendingPathComponent("emblemas") {
            loadFileURL(dir.appendingPathComponent("emblema.html"), allowingReadAccessTo: dir)
        }
    }
    required init?(coder: NSCoder) { fatalError() }

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        cargado = true
        if let p = pendiente { evaluateJavaScript(p) }
    }

    func aplicar(proyecto p: Proyecto, estado: String) {
        let e = p.emblemaEfectivo
        let tipo = e.hasPrefix("logo:") ? "logo" : e
        let logo = e.hasPrefix("logo:") ? String(e.dropFirst(5)) : ""
        let js = "cab({tipo:'\(tipo)',logo:'\(logo)',color:'\(p.color)',estado:'\(estado)'})"
        // El sondeo llama esto cada 1,2 s por ventana: si nada cambió, no se despierta a WebKit.
        if cargado && js == pendiente { return }
        pendiente = js
        if cargado { evaluateJavaScript(js) }
    }

    func mirar(_ x: Double, _ y: Double) {
        guard cargado, abs(x - ultimaMira.0) + abs(y - ultimaMira.1) > 0.02 else { return }
        ultimaMira = (x, y)
        evaluateJavaScript("cab({mira:[\(String(format: "%.3f", x)),\(String(format: "%.3f", y))]})")
    }

    func pausar(_ b: Bool) {
        if cargado { evaluateJavaScript("pausa(\(b))") }
    }
}

// MARK: - Contenedor (composición a mano para poder congelar el terminal al animar)

final class Contenedor: NSView {
    let tinte = NSView()
    var cabecera: NSView!
    var terminal: Termino!
    var emblema: Emblema!
    var instantanea: NSImageView?
    static let altoCabecera: CGFloat = 50

    override var isFlipped: Bool { true }

    override func layout() {
        super.layout()
        let b = bounds
        tinte.frame = b
        cabecera.frame = CGRect(x: 0, y: 0, width: b.width, height: Self.altoCabecera)
        // La mascota vive en la cabecera, encima de todo: nada del terminal la cruza.
        emblema.frame = CGRect(x: b.width - 76, y: -1, width: 64, height: 64)
        terminal.frame = CGRect(x: 16, y: Self.altoCabecera + 2, width: b.width - 28, height: b.height - Self.altoCabecera - 20)
        instantanea?.frame = terminal.frame
    }
}

// MARK: - Ventana de terminal de ADA

final class VentanaTerminal: NSWindow, NSWindowDelegate, LocalProcessTerminalViewDelegate {
    let uid = UUID()
    let numero: Int
    private(set) var proyecto: Proyecto
    let modelo: ModeloVentana
    let terminal: Termino
    let emblema = Emblema()
    let contenedor = Contenedor()
    private var fondo: NSView!
    private var capaTinte = CAGradientLayer()
    private var capaBase = CALayer()
    var tituloCrudo = ""
    var estado: EstadoSesion = .terminal
    private var estadoDesde = Date()
    private var cerrando = false
    var tamanoLetra: CGFloat = 13

    var pidShell: pid_t { terminal.process?.shellPid ?? 0 }

    init(proyecto: Proyecto, numero: Int, orden: String, carpeta: String) {
        self.proyecto = proyecto
        self.numero = numero
        self.modelo = ModeloVentana(proyecto: proyecto)
        self.terminal = Termino(frame: CGRect(x: 0, y: 0, width: 800, height: 500))
        super.init(contentRect: NSRect(x: 0, y: 0, width: 980, height: 640),
                   styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                   backing: .buffered, defer: false)
        modelo.ventana = self
        delegate = self
        isReleasedWhenClosed = false
        titlebarAppearsTransparent = true
        titleVisibility = .hidden
        for b in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { standardWindowButton(b)?.isHidden = true }
        backgroundColor = .clear
        isOpaque = false
        hasShadow = true
        appearance = NSAppearance(named: .darkAqua)
        minSize = NSSize(width: 520, height: 320)
        collectionBehavior = [.fullScreenPrimary, .managed]
        tabbingMode = .disallowed

        armarVista()
        configurarTerminal()
        aplicarProyecto()
        arrancar(orden: orden, carpeta: carpeta)
    }

    private func armarVista() {
        let vidrio: NSView
        if #available(macOS 26.0, *) {
            let g = NSGlassEffectView()
            g.cornerRadius = 18
            g.contentView = contenedor
            vidrio = g
        } else {
            let v = NSVisualEffectView()
            v.material = .hudWindow
            v.blendingMode = .behindWindow
            v.state = .active
            v.wantsLayer = true
            v.layer?.cornerRadius = 18
            v.layer?.masksToBounds = true
            contenedor.frame = v.bounds
            contenedor.autoresizingMask = [.width, .height]
            v.addSubview(contenedor)
            vidrio = v
        }
        fondo = vidrio
        contentView = vidrio

        contenedor.wantsLayer = true
        contenedor.tinte.wantsLayer = true
        contenedor.tinte.layer?.addSublayer(capaBase)
        contenedor.tinte.layer?.addSublayer(capaTinte)
        contenedor.tinte.layer?.cornerRadius = 18
        contenedor.tinte.layer?.masksToBounds = true
        contenedor.tinte.postsFrameChangedNotifications = true
        NotificationCenter.default.addObserver(forName: NSView.frameDidChangeNotification, object: contenedor.tinte, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.ajustarCapas() }
        }

        let cab = NSHostingView(rootView: Cabecera(m: modelo).environmentObject(Estado.compartido))
        cab.sizingOptions = []
        cab.wantsLayer = true
        cab.layer?.backgroundColor = .clear

        contenedor.addSubview(contenedor.tinte)
        contenedor.addSubview(terminal)
        contenedor.addSubview(cab)
        contenedor.addSubview(emblema)
        contenedor.cabecera = cab
        contenedor.terminal = terminal
        contenedor.emblema = emblema
    }

    private func ajustarCapas() {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        capaBase.frame = contenedor.tinte.bounds
        capaTinte.frame = contenedor.tinte.bounds
        CATransaction.commit()
    }

    private func configurarTerminal() {
        terminal.processDelegate = self
        terminal.font = NSFont.monospacedSystemFont(ofSize: tamanoLetra, weight: .regular)
        terminal.optionAsMetaKey = false        // teclado español: ⌥ escribe @, [, ], {, }, |, \
        terminal.nativeForegroundColor = NSColor(srgbRed: 0.90, green: 0.91, blue: 0.94, alpha: 1)
        terminal.nativeBackgroundColor = NSColor(srgbRed: 0, green: 0, blue: 0, alpha: 0)
        terminal.installColors(Paleta.ansi)
        terminal.wantsLayer = true
        terminal.layer?.backgroundColor = .clear
    }

    private func arrancar(orden: String, carpeta: String) {
        var env = ProcessInfo.processInfo.environment
        env["TERM"] = "xterm-256color"
        env["COLORTERM"] = "truecolor"
        env["TERM_PROGRAM"] = "ADA"
        env["LANG"] = env["LANG"] ?? "es_CL.UTF-8"
        env["ADA_PROYECTO"] = proyecto.id
        env["CABINA_PROYECTO"] = proyecto.id   // compatibilidad con guiones viejos
        // ADA puede haber heredado variables de la sesión de Claude que la abrió: se limpian.
        for k in env.keys where k.hasPrefix("CLAUDE") || k.hasPrefix("TERM_SESSION") || k == "OLDPWD" || k == "PWD" || k == "SHLVL" {
            env[k] = nil
        }
        let lista = env.map { "\($0.key)=\($0.value)" }
        let guion = orden.isEmpty ? "exec /bin/zsh -l -i" : "\(orden); exec /bin/zsh -l -i"
        terminal.startProcess(executable: "/bin/zsh", args: ["-l", "-i", "-c", guion], environment: lista,
                              execName: "-zsh", currentDirectory: carpeta)
    }

    // MARK: Proyecto, estado y apariencia

    /// Tamaño (columnas, filas) que pidió el celular, o nil si la terminal sigue el tamaño de la ventana.
    private(set) var tamCelular: [Int]?

    func ajustarAlCelular(_ tam: [Int]?) {
        if let tam, tam.count == 2 {
            let c = max(28, min(220, tam[0])), r = max(10, min(150, tam[1]))
            if tamCelular == [c, r] { return }
            guard let t = Pantalla.terminal(de: terminal) else { return }
            tamCelular = [c, r]
            terminal.celular = true
            t.terminalLock.withLock { t.resize(cols: c, rows: r) }
            terminal.needsDisplay = true
        } else if tamCelular != nil {
            tamCelular = nil
            terminal.soltarCelular()
            terminal.needsDisplay = true
        }
    }

    func cambiarProyecto(_ p: Proyecto) {
        proyecto = p
        modelo.proyecto = p
        aplicarProyecto()
        Estado.compartido.sondear()
    }

    private func aplicarProyecto() {
        let (r, g, b) = rgb(proyecto.color)
        let acento = NSColor(srgbRed: r, green: g, blue: b, alpha: 1)
        if #available(macOS 26.0, *), let vidrio = fondo as? NSGlassEffectView {
            vidrio.tintColor = NSColor(srgbRed: 0.03 + r * 0.06, green: 0.035 + g * 0.06, blue: 0.05 + b * 0.06, alpha: 0.62)
        }
        capaBase.backgroundColor = NSColor(srgbRed: 0.02, green: 0.025, blue: 0.035, alpha: 0.38).cgColor
        capaTinte.type = .radial
        capaTinte.colors = [acento.withAlphaComponent(0.20).cgColor, acento.withAlphaComponent(0.0).cgColor]
        capaTinte.startPoint = CGPoint(x: 0.0, y: 0.0)
        capaTinte.endPoint = CGPoint(x: 0.9, y: 1.1)
        terminal.caretColor = acento
        terminal.selectedTextBackgroundColor = acento.withAlphaComponent(0.35)
        title = "\(proyecto.nombre) · \(modelo.titulo)"
        emblema.aplicar(proyecto: proyecto, estado: estadoEmblema)
    }

    var estadoEmblema: String {
        switch estado {
        case .trabajando: return "trabajando"
        case .esperando: return Date().timeIntervalSince(estadoDesde) > 900 ? "durmiendo" : "esperando"
        case .terminal: return "esperando"
        }
    }

    func actualizar(desde s: Sesion, numero n: Int?) {
        if s.estado != estado { estado = s.estado; estadoDesde = Date() }
        if modelo.estado != s.estado { modelo.estado = s.estado }
        if modelo.titulo != s.titulo { modelo.titulo = s.titulo; title = "\(proyecto.nombre) · \(s.titulo)" }
        if modelo.numero != n { modelo.numero = n }
        emblema.aplicar(proyecto: proyecto, estado: estadoEmblema)
    }

    func mirar(hacia p: NSPoint) {
        let e = emblema.convert(emblema.bounds, to: nil)
        let centro = convertToScreen(e)
        let dx = (p.x - centro.midX) / 420, dy = -(p.y - centro.midY) / 420
        emblema.mirar(max(-1, min(1, dx)), max(-1, min(1, dy)))
    }

    func presentar() {
        alphaValue = 0
        makeKeyAndOrderFront(nil)
        makeFirstResponder(terminal)
        NSAnimationContext.runAnimationGroup { c in
            c.duration = 0.22
            animator().alphaValue = 1
        }
    }

    private var animacion = 0

    /// Mueve y redimensiona con animación. El terminal queda congelado (una foto lo tapa)
    /// y se ajusta una sola vez al final, para no inundar a Claude Code con cambios de tamaño.
    func animarMarco(_ destino: NSRect) {
        if isMiniaturized { deminiaturize(nil) }
        if Ventanas.parecido(frame, destino, tolerancia: 1) { return }
        // Si llega otra animación antes de que termine la anterior (cambios rápidos de modo), se reutiliza
        // la misma foto y solo la última animación la quita. Antes se tomaba una foto nueva y la anterior
        // quedaba pegada para siempre encima del terminal (texto viejo superpuesto).
        animacion += 1
        let esta = animacion
        if contenedor.instantanea == nil, let rep = terminal.bitmapImageRepForCachingDisplay(in: terminal.bounds) {
            terminal.cacheDisplay(in: terminal.bounds, to: rep)
            let img = NSImage(size: terminal.bounds.size)
            img.addRepresentation(rep)
            let foto = NSImageView(image: img)
            foto.imageScaling = .scaleAxesIndependently
            foto.frame = terminal.frame
            contenedor.addSubview(foto, positioned: .above, relativeTo: terminal)
            contenedor.instantanea = foto
            terminal.isHidden = true
        }
        terminal.congelado = true
        NSAnimationContext.runAnimationGroup({ c in
            c.duration = 0.38
            c.timingFunction = CAMediaTimingFunction(controlPoints: 0.2, 0.9, 0.18, 1)
            animator().setFrame(destino, display: true)
        }, completionHandler: { [weak self] in
            Task { @MainActor in
                guard let self, self.animacion == esta else { return }
                self.terminal.descongelar()
                self.terminal.isHidden = false
                self.contenedor.instantanea?.removeFromSuperview()
                self.contenedor.instantanea = nil
                self.contenedor.needsLayout = true
            }
        })
    }

    func ajustarLetra(_ delta: CGFloat) {
        tamanoLetra = delta == 0 ? 13 : max(9, min(24, tamanoLetra + delta))
        terminal.font = NSFont.monospacedSystemFont(ofSize: tamanoLetra, weight: .regular)
    }

    // MARK: Delegados

    /// El vidrio de macOS se apaga (gris, sin tinte) cuando la ventana no es la activa.
    /// Las ventanas de ADA se dibujan siempre como activas para conservar el color.
    @objc func _hasActiveAppearance() -> Bool { true }
    @objc func _hasActiveAppearanceIgnoringKeyFocus() -> Bool { true }
    @objc func _hasKeyAppearance() -> Bool { true }

    func windowDidBecomeKey(_ notification: Notification) {
        modelo.activa = true
        makeFirstResponder(terminal)
    }
    func windowDidResignKey(_ notification: Notification) { modelo.activa = false }

    func windowDidChangeOcclusionState(_ notification: Notification) {
        emblema.pausar(!occlusionState.contains(.visible))
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if cerrando { return true }
        let s = Ventanero.compartido.sesiones().first { $0.propia == uid }
        guard let s, s.esClaude else { cerrarYa(); return false }
        let a = NSAlert()
        a.messageText = "¿Cerrar esta sesión de Claude?"
        a.informativeText = "«\(modelo.titulo)» sigue abierta. Si la cierras, se termina la conversación en curso (se puede retomar con claude --resume)."
        a.addButton(withTitle: "Cerrar sesión")
        a.addButton(withTitle: "Cancelar")
        a.beginSheetModal(for: self) { [weak self] r in
            if r == .alertFirstButtonReturn { self?.cerrarYa() }
        }
        return false
    }

    func cerrarYa() {
        guard !cerrando else { return }
        cerrando = true
        terminal.terminate()
        NSAnimationContext.runAnimationGroup({ c in
            c.duration = 0.18
            animator().alphaValue = 0
        }, completionHandler: { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                self.orderOut(nil)
                self.close()
                Ventanero.compartido.cerrada(self)
            }
        })
    }

    func sizeChanged(source: LocalProcessTerminalView, newCols: Int, newRows: Int) {}

    func setTerminalTitle(source: LocalProcessTerminalView, title: String) {
        tituloCrudo = title
        Estado.compartido.sondearPronto()
    }

    func hostCurrentDirectoryUpdate(source: TerminalView, directory: String?) {}

    func processTerminated(source: TerminalView, exitCode: Int32?) {
        DispatchQueue.main.async { [weak self] in self?.cerrarYa() }
    }

    func processFailedToStart(source: TerminalView, error: LocalProcessError) {
        Estado.compartido.avisar("No se pudo abrir el shell")
    }
}

// MARK: - Paleta ANSI (afinada para vidrio oscuro)

enum Paleta {
    static func c(_ h: String) -> SwiftTerm.Color {
        let (r, g, b) = rgb(h)
        return SwiftTerm.Color(red: UInt16(r * 65535), green: UInt16(g * 65535), blue: UInt16(b * 65535))
    }
    static let ansi: [SwiftTerm.Color] = [
        "#1C1E26", "#F0717A", "#7FD99A", "#F2C46D", "#7AA7FF", "#C49BFF", "#6FD6E8", "#D8DBE4",
        "#5C6170", "#FF8F97", "#9BEBB2", "#FFD68A", "#9BBDFF", "#D7B6FF", "#9BEBFA", "#FFFFFF",
    ].map(c)
}

// MARK: - Cabecera

struct Cabecera: View {
    @ObservedObject var m: ModeloVentana
    @Local private var encima = false

    var body: some View {
        HStack(spacing: 10) {
            BotonesVentana(m: m, visibles: encima || m.activa)
            Circle().fill(m.proyecto.tinte).frame(width: 7, height: 7)
                .shadow(color: m.proyecto.tinte.opacity(0.8), radius: 4)
            Text(m.proyecto.nombre.uppercased())
                .font(.system(size: 10.5, weight: .bold)).tracking(1.1)
                .foregroundStyle(m.proyecto.tinte)
            Text(m.titulo)
                .font(.system(size: 12.5, weight: .medium))
                .foregroundStyle(.white.opacity(0.9))
                .lineLimit(1)
            Spacer(minLength: 8)
            if m.estado != .terminal {
                HStack(spacing: 6) {
                    PuntoEstado(estado: m.estado, tinte: m.proyecto.tinte)
                    Text(m.estado.texto).font(.system(size: 10.5, weight: .medium))
                        .foregroundStyle(m.estado == .trabajando ? m.proyecto.tinte : .white.opacity(0.6))
                }
                .padding(.horizontal, 9).padding(.vertical, 4)
                .background(Capsule().fill(.white.opacity(0.06)))
            }
            if let n = m.numero, n <= 9 {
                Text("⌘⇧\(n)").font(.system(size: 10, weight: .medium, design: .rounded)).foregroundStyle(.white.opacity(0.35))
            }
        }
        .padding(.leading, 16).padding(.trailing, 80)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
        .gesture(WindowDragGesture())
        .onTapGesture(count: 2) { m.ventana?.zoom(nil) }
        .onHover { encima = $0 }
        .overlay(alignment: .bottom) {
            Rectangle().fill(LinearGradient(colors: [.clear, m.proyecto.tinte.opacity(0.35), .clear],
                                            startPoint: .leading, endPoint: .trailing))
                .frame(height: 1)
        }
        .animation(.easeOut(duration: 0.15), value: encima)
        .environment(\.colorScheme, .dark)
    }
}

struct BotonesVentana: View {
    @ObservedObject var m: ModeloVentana
    let visibles: Bool

    var body: some View {
        HStack(spacing: 7) {
            boton("xmark") { m.ventana?.performClose(nil) }
            boton("minus") { m.ventana?.miniaturize(nil) }
            boton("arrow.up.left.and.arrow.down.right") { m.ventana?.zoom(nil) }
        }
        .opacity(visibles ? 1 : 0.35)
    }

    func boton(_ icono: String, _ accion: @escaping () -> Void) -> some View {
        BotonVentana(icono: icono, tinte: m.proyecto.tinte, accion: accion)
    }
}

struct BotonVentana: View {
    let icono: String
    let tinte: Color
    let accion: () -> Void
    @Local private var encima = false

    var body: some View {
        Button(action: accion) {
            ZStack {
                Circle().fill(encima ? tinte.opacity(0.9) : .white.opacity(0.16))
                Image(systemName: icono).font(.system(size: 6.5, weight: .heavy))
                    .foregroundStyle(.black.opacity(encima ? 0.75 : 0))
            }
            .frame(width: 12, height: 12)
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .onHover { encima = $0 }
    }
}
