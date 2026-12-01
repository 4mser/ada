import AppKit
import CoreImage.CIFilterBuiltins
import IOKit.pwr_mgt
import IOKit.ps
import SwiftTerm

// MARK: - Remoto: ADA en el celular
//
// ADA se conecta al puente local (Node, 127.0.0.1:8770) con la llave de ~/.ada/llave-local.
// Le manda la lista de sesiones cuando cambia y la pantalla de las sesiones que el celular está mirando;
// recibe órdenes (escribir, teclas, nueva sesión) y solo las aplica sobre sus propias ventanas.

@MainActor
final class Remoto: NSObject, URLSessionWebSocketDelegate {
    static let compartido = Remoto()

    private var tarea: URLSessionWebSocketTask?
    private var sesionURL: URLSession?
    private var conectado = false
    private var reintento: TimeInterval = 1
    private var ultimaLista = ""
    private var vistas: Set<String> = []
    private var tamanos: [String: [Int]] = [:]       // id → [columnas, filas] que pidió el celular
    private var telefonos = 0
    private var ultimaPantalla: [String: Int] = [:]
    private var historiaEnviada: [String: (Int, Int)] = [:]   // id → (fila absoluta hasta donde se mandó, columnas)
    private var ultimosVistazos = ""
    private var ultimosProyectos = ""
    private var ticks = 0
    private var reloj: Timer?
    private var ventanaQR: NSWindow?

    static let puerto = 8771   // puerto interno del puente (Tailscale Funnel solo publica el 8770)
    static var llave: String? {
        (try? String(contentsOfFile: NSHomeDirectory() + "/.ada/llave-local", encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func arrancar() {
        asegurarAcceso()
        // Las mascotas de todos los proyectos quedan grabadas (el celular las muestra aunque no haya ventana abierta).
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
            for p in Estado.compartido.proyectos {
                let e = p.emblemaEfectivo
                let k = ClaveEmblema(tipo: e.hasPrefix("logo:") ? "logo" : e, color: p.color, logo: e.hasPrefix("logo:") ? String(e.dropFirst(5)) : "")
                Grabados.compartido.pedir(k) { _ in }
            }
        }
        // Despierto para el celular: enchufado siempre; con batería, solo si una sesión trabaja.
        Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.revisarReposo() }
        }
        revisarReposo()
        // Cada 5 min: puente vivo y Tailscale Funnel activo (si ya se configuró una vez).
        Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.asegurarAcceso() }
        }
        conectar()
        // 6 veces por segundo: si alguien mira una pantalla y cambió, se manda. La lista solo si cambió.
        reloj = Timer.scheduledTimer(withTimeInterval: 1.0 / 6, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tic() }
        }
    }

    // MARK: Reposo
    //
    // Evita que el Mac entre en reposo (lo que cortaría la conexión con el celular). No toca el bloqueo
    // ni el apagado de pantalla: es lo mismo que `caffeinate -i`.
    private var asercion: IOPMAssertionID = 0

    private func revisarReposo() {
        let fuente = IOPSGetProvidingPowerSourceType(IOPSCopyPowerSourcesInfo()?.takeRetainedValue())?.takeUnretainedValue() as String?
        let enchufado = fuente == kIOPMACPowerKey
        let quiere = enchufado || Estado.compartido.trabajando > 0
        if quiere && asercion == 0 {
            IOPMAssertionCreateWithName(kIOPMAssertPreventUserIdleSystemSleep as CFString, IOPMAssertionLevel(kIOPMAssertionLevelOn),
                                        "ADA: acceso desde el celular" as CFString, &asercion)
        } else if !quiere && asercion != 0 {
            IOPMAssertionRelease(asercion)
            asercion = 0
        }
    }

    /// Corre «ada remoto asegurar» en segundo plano (callado y con tiempo límite).
    private func asegurarAcceso() {
        DispatchQueue.global(qos: .utility).async {
            // El comando ada: el de ~/ada o el que se enlazó en el PATH (ver README).
            let rutas = [NSHomeDirectory() + "/ada/bin/ada", "/usr/local/bin/ada", "/opt/homebrew/bin/ada"]
            guard let ruta = rutas.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return }
            let p = Process()
            p.executableURL = URL(fileURLWithPath: ruta)
            p.arguments = ["remoto", "asegurar"]
            p.standardOutput = FileHandle.nullDevice
            p.standardError = FileHandle.nullDevice
            try? p.run()
            p.waitUntilExit()
        }
    }

    // MARK: Conexión

    private func conectar() {
        guard tarea == nil, let llave = Self.llave,
              let url = URL(string: "ws://127.0.0.1:\(Self.puerto)/ada") else {
            programarReintento(); return
        }
        var req = URLRequest(url: url)
        req.setValue("Bearer \(llave)", forHTTPHeaderField: "Authorization")
        let s = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
        sesionURL = s
        let t = s.webSocketTask(with: req)
        t.maximumMessageSize = 4_000_000
        tarea = t
        t.resume()
        recibir(t)
    }

    private func programarReintento() {
        let espera = reintento
        reintento = min(30, reintento * 2)
        DispatchQueue.main.asyncAfter(deadline: .now() + espera) { [weak self] in self?.conectar() }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        Task { @MainActor in
            self.conectado = true
            self.reintento = 1
            self.ultimaLista = ""
            self.ultimaPantalla = [:]
            self.historiaEnviada = [:]
            self.ultimosVistazos = ""
            self.ultimosProyectos = ""
            self.tic()
        }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        Task { @MainActor in self.caida(webSocketTask) }
    }

    private func caida(_ t: URLSessionWebSocketTask) {
        guard t === tarea else { return }
        tarea = nil
        conectado = false
        vistas = []
        tamanos = [:]
        telefonos = 0
        aplicarTamanos()
        sesionURL?.invalidateAndCancel()
        sesionURL = nil
        programarReintento()
    }

    private func recibir(_ t: URLSessionWebSocketTask) {
        t.receive { [weak self] r in
            Task { @MainActor in
                guard let self else { return }
                switch r {
                case .failure: self.caida(t)
                case .success(let m):
                    if case .string(let s) = m, let d = s.data(using: .utf8),
                       let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { self.atender(o) }
                    self.recibir(t)
                }
            }
        }
    }

    private func mandar(_ o: [String: Any]) {
        guard conectado, let t = tarea, let d = try? JSONSerialization.data(withJSONObject: o),
              let s = String(data: d, encoding: .utf8) else { return }
        t.send(.string(s)) { _ in }
    }

    // MARK: Órdenes del celular

    private func atender(_ o: [String: Any]) {
        switch o["t"] as? String {
        case "viendo":
            vistas = Set(o["ids"] as? [String] ?? [])
            telefonos = o["telefonos"] as? Int ?? (vistas.isEmpty ? 0 : 1)
            tamanos = [:]
            for (k, v) in (o["tam"] as? [String: Any]) ?? [:] { if let a = v as? [Int], a.count == 2 { tamanos[k] = a } }
            for id in vistas { ultimaPantalla[id] = nil; historiaEnviada[id] = nil }   // la primera vez se manda completa
            if telefonos > 0 { ultimosVistazos = "" }
            aplicarTamanos()
        case "escribir":
            guard let v = ventana(o["id"]), let texto = o["texto"] as? String else { return }
            v.terminal.send(txt: texto)
            if o["enter"] as? Bool == true {
                // Claude Code distingue pegar de teclear: el Enter va aparte, un instante después.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { v.terminal.send(txt: "\r") }
            }
        case "tecla":
            guard let v = ventana(o["id"]), let k = o["k"] as? String, let s = Self.teclas[k] else { return }
            v.terminal.send(txt: s)
        case "nueva":
            nuevaDesdeCelular(o)
        case "enfocar":
            guard let v = ventana(o["id"]) else { return }
            if v.isMiniaturized { v.deminiaturize(nil) }
            v.makeKeyAndOrderFront(nil)
            NSApp.activate()
        case "cerrar":
            ventana(o["id"])?.cerrarYa()
        case "mover":
            let e = Estado.compartido
            guard let v = ventana(o["id"]), let pid = o["proyecto"] as? String, let p = e.proyectos.first(where: { $0.id == pid }) else { return }
            v.cambiarProyecto(p)
        case "ordenar":
            let e = Estado.compartido
            e.ordenar(Modo(rawValue: o["modo"] as? String ?? "") ?? e.ultimoModo)
        case "permisos":
            if let m = o["modo"] as? String, ["auto", "acceptEdits", "bypassPermissions", "manual"].contains(m) {
                UserDefaults.standard.set(m, forKey: "modoPermisos")
                ultimosProyectos = ""
                mandarProyectos()
            }
        case "vinculo":
            if let url = o["url"] as? String { mostrarQR(url, publico: o["publico"] as? Bool ?? false) }
        case "confirmarVinculo":
            // Última llave de la vinculación: alguien que solo vio el QR no puede aceptar acá.
            guard let id = o["id"] as? String else { return }
            let nombre = (o["nombre"] as? String) ?? "un celular"
            let a = NSAlert()
            a.messageText = "¿Vincular «\(nombre)» con ADA?"
            a.informativeText = "Ese dispositivo podrá ver y controlar tus sesiones desde cualquier lugar. Acepta solo si lo estás vinculando tú ahora."
            a.addButton(withTitle: "Vincular")
            a.addButton(withTitle: "Rechazar")
            NSApp.activate()
            let si = a.runModal() == .alertFirstButtonReturn
            mandar(["t": "confirmado", "id": id, "ok": si])
        case "vinculado":
            ventanaQR?.close()
            Estado.compartido.avisar("Celular vinculado: \(o["nombre"] as? String ?? "")")
        default: break
        }
    }

    /// Abre una sesión pedida desde el celular: proyecto conocido, cualquier carpeta del Mac o un proyecto nuevo.
    private func nuevaDesdeCelular(_ o: [String: Any]) {
        let e = Estado.compartido
        let pedido = o["pedido"] as? String ?? ""
        let texto = o["texto"] as? String
        var carpeta: String? = nil
        if let c = o["carpeta"] as? String, !c.isEmpty {
            let r = ((c as NSString).expandingTildeInPath as NSString).standardizingPath
            guard r == NSHomeDirectory() || r.hasPrefix(NSHomeDirectory() + "/") else { return fallo(pedido, "Solo carpetas dentro de tu casa") }
            carpeta = r
        }
        var p: Proyecto?
        if let n = o["nuevoProyecto"] as? [String: Any], let carpeta {
            p = e.crearProyecto(nombre: n["nombre"] as? String ?? "", color: n["color"] as? String ?? "", carpeta: carpeta)
            if p == nil { return fallo(pedido, "No pude crear el proyecto") }
        } else if let id = o["proyecto"] as? String, !id.isEmpty {
            p = e.proyectos.first { $0.id == id }
        } else if let carpeta {
            p = e.proyecto(deCarpeta: carpeta) ?? e.proyectos.first { $0.id == "personal" } ?? e.proyectos.first
        }
        guard let p else { return fallo(pedido, "No conozco ese proyecto") }
        guard let v = e.nueva(p, carpeta: carpeta, texto: texto) else { return fallo(pedido, "No existe la carpeta") }
        e.sondear()
        ultimaLista = ""
        tic()
        mandar(["t": "abierta", "id": v.uid.uuidString, "pedido": pedido])
    }

    private func fallo(_ pedido: String, _ texto: String) {
        mandar(["t": "abierta", "pedido": pedido, "error": texto])
    }

    /// El celular nunca cambia el tamaño de una terminal: redimensionar el PTY hace que Claude Code
    /// se redibuje y desordena la ventana del Mac. El celular se adapta solo a lo que muestra el Mac.
    /// Si alguna quedó con el tamaño de un celular (versión anterior), vuelve al de su ventana.
    private func aplicarTamanos() {
        for v in Ventanero.compartido.ventanas.values where v.tamCelular != nil {
            v.ajustarAlCelular(nil)
        }
    }

    private func mandarProyectos() {
        let e = Estado.compartido
        let lista: [[String: Any]] = e.proyectos.map {
            ["id": $0.id, "nombre": $0.nombre, "color": $0.color, "emblema": $0.emblemaEfectivo, "carpeta": $0.carpeta]
        }
        let modo = UserDefaults.standard.string(forKey: "modoPermisos") ?? "auto"
        guard let d = try? JSONSerialization.data(withJSONObject: [lista, modo] as [Any], options: .sortedKeys),
              let firma = String(data: d, encoding: .utf8), firma != ultimosProyectos else { return }
        ultimosProyectos = firma
        mandar(["t": "proyectos", "lista": lista, "permisos": modo, "modo": e.ultimoModo.rawValue])
    }

    static let teclas: [String: String] = [
        "esc": "\u{1b}", "enter": "\r", "tab": "\t", "shift-tab": "\u{1b}[Z", "arriba": "\u{1b}[A", "abajo": "\u{1b}[B",
        "ctrl-c": "\u{03}", "1": "1", "2": "2", "3": "3", "4": "4", "izquierda": "\u{1b}[D", "derecha": "\u{1b}[C",
        "y": "y", "n": "n", "ctrl-r": "\u{12}", "ctrl-o": "\u{0f}", "ctrl-l": "\u{0c}", "espacio": " ", "borrar": "\u{7f}",
        "barra": "/",
    ]

    /// Solo ventanas propias de ADA: las de Terminal.app no se controlan desde el celular.
    private func ventana(_ id: Any?) -> VentanaTerminal? {
        guard let s = id as? String, let u = UUID(uuidString: s) else { return nil }
        return Ventanero.compartido.ventana(u)
    }

    // MARK: Lo que se manda

    private func tic() {
        guard conectado else { return }
        let e = Estado.compartido
        let lista: [[String: Any]] = e.ordenadas.map { s in
            let p = e.proyecto(de: s)
            var estado: String
            switch s.estado {
            case .trabajando: estado = "trabajando"
            case .esperando: estado = Date().timeIntervalSince(s.desde) > 900 ? "durmiendo" : "esperando"
            case .terminal: estado = "terminal"
            }
            var d: [String: Any] = ["id": s.id, "titulo": s.titulo, "estado": estado,
                                    "desde": Int(s.desde.timeIntervalSince1970 * 1000), "propia": s.propia != nil]
            if let p { d["proyecto"] = ["id": p.id, "nombre": p.nombre, "color": p.color, "emblema": p.emblemaEfectivo] }
            if let v = ventana(s.id) { d["numero"] = v.numero; d["celular"] = vistas.contains(s.id) }
            return d
        }
        mandarProyectos()
        if let datos = try? JSONSerialization.data(withJSONObject: lista, options: .sortedKeys),
           let firma = String(data: datos, encoding: .utf8), firma != ultimaLista {
            ultimaLista = firma
            mandar(["t": "sesiones", "lista": lista])
        }
        for id in vistas {
            guard let v = ventana(id), let p = Pantalla.capturar(v.terminal) else { continue }
            let h = p.firma
            if ultimaPantalla[id] == h { continue }
            ultimaPantalla[id] = h
            var m = p.json
            m["t"] = "pantalla"
            m["id"] = id
            mandar(m)
            mandarHistoria(id, v)
        }
        // Vistazo de todas las sesiones (últimas líneas) para las tarjetas del celular: ~1 vez por segundo.
        ticks += 1
        if telefonos > 0, ticks % 6 == 0 {
            var vz: [String: [String]] = [:]
            for v in Ventanero.compartido.ventanas.values { vz[v.uid.uuidString] = Pantalla.vistazo(v.terminal) }
            if let d = try? JSONSerialization.data(withJSONObject: vz, options: .sortedKeys),
               let firma = String(data: d, encoding: .utf8), firma != ultimosVistazos {
                ultimosVistazos = firma
                mandar(["t": "vistazos", "mapa": vz])
            }
        }
    }

    /// Lo que subió por encima de la pantalla (historial): solo lo nuevo; completo si cambió el ancho.
    private func mandarHistoria(_ id: String, _ v: VentanaTerminal) {
        guard let h = Pantalla.historia(v.terminal) else { return }
        let previo = historiaEnviada[id]
        let reiniciar = previo == nil || previo!.1 != h.cols || previo!.0 > h.fin
        let desde = reiniciar ? max(h.inicio, h.fin - 600) : previo!.0
        if !reiniciar && desde >= h.fin { return }
        historiaEnviada[id] = (h.fin, h.cols)
        mandar(["t": "historia", "id": id, "reiniciar": reiniciar, "filas": Pantalla.filas(v.terminal, desde: desde, hasta: h.fin)])
    }

    // MARK: Vincular el celular (QR)

    func pedirVinculo() {
        guard conectado else {
            Estado.compartido.avisar("El puente de ADA no está corriendo")
            return
        }
        mandar(["t": "pedirVinculo"])
    }

    func desvincular() {
        mandar(["t": "desvincular"])
        Estado.compartido.avisar("Celulares desvinculados")
    }

    private func mostrarQR(_ url: String, publico: Bool) {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(url.utf8)
        f.correctionLevel = "M"
        guard let ci = f.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
              let cg = CIContext().createCGImage(ci, from: ci.extent) else { return }
        ventanaQR?.close()
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 380, height: 470), styleMask: [.titled, .closable],
                         backing: .buffered, defer: false)
        w.title = "Vincular celular"
        w.isReleasedWhenClosed = false
        let img = NSImageView(image: NSImage(cgImage: cg, size: NSSize(width: 300, height: 300)))
        img.frame = NSRect(x: 40, y: 130, width: 300, height: 300)
        let texto = NSTextField(wrappingLabelWithString: publico
            ? "Escanéalo con la cámara del celular y confirma con tu huella. El código sirve una vez y vence en 2 minutos; después ADA te pide aceptar acá."
            : "Falta activar el acceso desde internet (Tailscale Funnel). Este código solo funcionaría en este Mac.")
        texto.frame = NSRect(x: 30, y: 30, width: 320, height: 80)
        texto.alignment = .center
        w.contentView?.addSubview(img)
        w.contentView?.addSubview(texto)
        w.center()
        w.makeKeyAndOrderFront(nil)
        NSApp.activate()
        ventanaQR = w
    }
}

// MARK: - Pantalla: lo que muestra una terminal, en tramos de texto con su color

struct Pantalla {
    let json: [String: Any]
    let firma: Int

    /// La Terminal de SwiftTerm no es pública desde la vista; se obtiene por reflexión y se lee con su propio
    /// candado (el mismo que usa SwiftTerm al dibujar). La caché es débil y se compara la vista: antes se guardaba
    /// por dirección de memoria y una ventana nueva podía heredar la terminal de una ya cerrada (se veía la anterior).
    private final class Enlace { weak var vista: TerminalView?; let terminal: SwiftTerm.Terminal
        init(_ v: TerminalView, _ t: SwiftTerm.Terminal) { vista = v; terminal = t } }
    @MainActor private static var cache: [ObjectIdentifier: Enlace] = [:]

    @MainActor static func terminal(de v: TerminalView) -> SwiftTerm.Terminal? {
        if let e = cache[ObjectIdentifier(v)], e.vista === v { return e.terminal }
        cache = cache.filter { $0.value.vista != nil }
        var m: Mirror? = Mirror(reflecting: v)
        while let actual = m {
            for c in actual.children where c.label == "terminal" {
                if let t = c.value as? SwiftTerm.Terminal { cache[ObjectIdentifier(v)] = Enlace(v, t); return t }
                if let o = c.value as? Optional<SwiftTerm.Terminal>, let t = o { cache[ObjectIdentifier(v)] = Enlace(v, t); return t }
            }
            m = actual.superclassMirror
        }
        return nil
    }

    /// Filas del búfer en coordenadas absolutas (no se mueven al hacer scroll en el Mac).
    /// La pantalla viva son las últimas `rows` filas; lo de arriba es historial.
    private static func totalFilas(_ t: SwiftTerm.Terminal) -> Int {
        var lo = t.buffer.totalLinesTrimmed, hi = lo + 200_000
        while lo < hi { let mid = (lo + hi) / 2; if t.getScrollInvariantLine(row: mid) != nil { lo = mid + 1 } else { hi = mid } }
        return lo
    }

    private static func tramos(_ t: SwiftTerm.Terminal, _ linea: BufferLine, cols: Int) -> [[Any]] {
        var tramos: [[Any]] = []
        var texto = "", clave: Attribute? = nil
        func cerrar() {
            guard let a = clave, !texto.isEmpty else { return }
            tramos.append([texto, color(a.fg), color(a.bg), Int(a.style.rawValue)])
        }
        var x = 0
        while x < min(cols, linea.count) {
            let cd = linea[x]
            if cd.width == 0 { x += 1; continue }   // segunda mitad de un carácter ancho
            let a = cd.attribute
            if a != clave { cerrar(); texto = ""; clave = a }
            let s = t.getText(for: cd)
            texto += s.isEmpty || s == "\u{0}" ? " " : s
            x += 1
        }
        cerrar()
        // Sin espacios de relleno a la derecha (tramos sin fondo).
        while let u = tramos.last, (u[0] as? String)?.trimmingCharacters(in: .whitespaces).isEmpty == true, u[2] is NSNull {
            tramos.removeLast()
        }
        if let u = tramos.last, u[2] is NSNull, let s = u[0] as? String {
            var u2 = u; u2[0] = String(s.reversed().drop(while: { $0 == " " }).reversed()); tramos[tramos.count - 1] = u2
        }
        return tramos
    }

    struct Historia { let inicio: Int; let fin: Int; let cols: Int }

    @MainActor static func historia(_ v: TerminalView) -> Historia? {
        guard let t = terminal(de: v) else { return nil }
        return t.terminalLock.withLock {
            guard !t.isCurrentBufferAlternate else { return nil }
            let total = totalFilas(t)
            return Historia(inicio: t.buffer.totalLinesTrimmed, fin: max(t.buffer.totalLinesTrimmed, total - t.rows), cols: t.cols)
        }
    }

    @MainActor static func filas(_ v: TerminalView, desde: Int, hasta: Int) -> [[[Any]]] {
        guard let t = terminal(de: v), desde < hasta else { return [] }
        return t.terminalLock.withLock {
            (desde..<hasta).map { r in t.getScrollInvariantLine(row: r).map { tramos(t, $0, cols: t.cols) } ?? [] }
        }
    }

    /// Últimas líneas con texto de la pantalla, sin formato (para la tarjeta de cada sesión).
    @MainActor static func vistazo(_ v: TerminalView, lineas: Int = 6) -> [String] {
        guard let t = terminal(de: v) else { return [] }
        return t.terminalLock.withLock {
            let total = totalFilas(t)
            var res: [String] = []
            var r = total - 1
            while r >= max(t.buffer.totalLinesTrimmed, total - t.rows - 40), res.count < lineas {
                if let l = t.getScrollInvariantLine(row: r) {
                    var s = ""
                    for x in 0..<min(t.cols, l.count) { let c = l[x]; if c.width == 0 { continue }; let ch = t.getText(for: c); s += ch.isEmpty || ch == "\u{0}" ? " " : ch }
                    let limpio = s.trimmingCharacters(in: .whitespaces)
                    // Se saltan las líneas de puro marco (bordes de cajas de Claude Code).
                    if !limpio.isEmpty, limpio.unicodeScalars.contains(where: { CharacterSet.alphanumerics.contains($0) }) {
                        res.insert(String(limpio.prefix(120)), at: 0)
                    }
                }
                r -= 1
            }
            return res
        }
    }

    @MainActor static func capturar(_ v: TerminalView) -> Pantalla? {
        guard let t = terminal(de: v) else { return nil }
        return t.terminalLock.withLock {
            let cols = t.cols, rows = t.rows
            let base = t.isCurrentBufferAlternate ? nil : Optional(totalFilas(t) - rows)
            var filas: [[[Any]]] = []
            var h = Hasher()
            for y in 0..<rows {
                let linea = base.flatMap { t.getScrollInvariantLine(row: $0 + y) } ?? t.getLine(row: y)
                let tr = linea.map { tramos(t, $0, cols: cols) } ?? []
                for x in tr { h.combine(x[0] as? String); h.combine(x[3] as? Int); h.combine("\(x[1])\(x[2])") }
                h.combine(y)
                filas.append(tr)
            }
            let cx = t.buffer.x, cy = t.buffer.y
            h.combine(cx); h.combine(cy); h.combine(cols)
            return Pantalla(json: ["cols": cols, "rows": rows, "cx": cx, "cy": cy, "filas": filas], firma: h.finalize())
        }
    }

    private static func color(_ c: Attribute.Color) -> Any {
        switch c {
        case .ansi256(let n): return Int(n)
        case .trueColor(let r, let g, let b): return String(format: "#%02x%02x%02x", r, g, b)
        default: return NSNull()
        }
    }
}
