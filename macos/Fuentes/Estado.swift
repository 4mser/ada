import AppKit
import SwiftUI
import UserNotifications
import ServiceManagement

@MainActor
final class Estado: ObservableObject {
    static let compartido = Estado()

    @Published var proyectos: [Proyecto] = []
    @Published var sesiones: [Sesion] = []
    @Published var perfilesInstalados: Set<String> = []
    @Published var aviso: String?
    @Published var accesibilidad = Ventanas.accesibilidad
    @Published var permisoTerminal = true
    @Published var arrastrando = false
    @Published var ultimoModo: Modo = Modo(rawValue: UserDefaults.standard.string(forKey: "modo") ?? "") ?? .cuadricula {
        didSet { UserDefaults.standard.set(ultimoModo.rawValue, forKey: "modo") }
    }

    @Published var lado: LadoPanel = LadoPanel(rawValue: UserDefaults.standard.string(forKey: "lado") ?? "") ?? .izquierda {
        didSet { UserDefaults.standard.set(lado.rawValue, forKey: "lado"); alCambiarFijado?() }
    }
    /// Panel escondido en el borde (sale al acercar el cursor) o fijo.
    @Published var escondido: Bool = Estado.ajuste("escondido", false) {
        didSet { UserDefaults.standard.set(escondido, forKey: "escondido"); alCambiarFijado?() }
    }
    @Published var notificar: Bool = Estado.ajuste("notificar", true) {
        didSet { UserDefaults.standard.set(notificar, forKey: "notificar") }
    }
    @Published var zonasArrastre: Bool = Estado.ajuste("zonas", true) {
        didSet { UserDefaults.standard.set(zonasArrastre, forKey: "zonas") }
    }
    @Published var autoOrden: Bool = Estado.ajuste("autoOrden", false) {
        didSet { UserDefaults.standard.set(autoOrden, forKey: "autoOrden") }
    }
    @Published var encima: Bool = Estado.ajuste("encima", true) {
        didSet { UserDefaults.standard.set(encima, forKey: "encima"); alCambiarFijado?() }
    }
    @Published var alIniciar: Bool = SMAppService.mainApp.status == .enabled {
        didSet {
            do { alIniciar ? try SMAppService.mainApp.register() : try SMAppService.mainApp.unregister() }
            catch { avisar("No se pudo cambiar el inicio automático") }
        }
    }

    var alCambiarFijado: (() -> Void)?
    var alternarPanel: (() -> Void)?
    var otraPantalla: (() -> Void)?
    var anchoPanel: () -> CGRect? = { nil }

    private var registro: [String: (EstadoSesion, Date)] = [:]
    private var intentados: Set<String> = []
    private var sondeando = false
    private var conteoVentanas = 0
    private var tareaAviso: DispatchWorkItem?

    static func ajuste(_ k: String, _ d: Bool) -> Bool { UserDefaults.standard.object(forKey: k) as? Bool ?? d }

    // MARK: Arranque

    func arrancar() {
        cargarProyectos()
        refrescarPerfiles { [weak self] in
            guard let self else { return }
            let faltan = self.proyectos.filter { !self.perfilesInstalados.contains($0.perfil) }
            if !faltan.isEmpty { self.instalarColores() }
        }
        Timer.scheduledTimer(withTimeInterval: 1.2, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.sondear() }
        }
        sondear()
    }

    func cargarProyectos() {
        let fm = FileManager.default
        try? fm.createDirectory(at: Rutas.base, withIntermediateDirectories: true)
        if !fm.fileExists(atPath: Rutas.proyectos.path) {
            try? Data(configuracionInicial.utf8).write(to: Rutas.proyectos)
        }
        if let d = try? Data(contentsOf: Rutas.proyectos),
           let c = try? JSONDecoder().decode(Configuracion.self, from: d) {
            proyectos = c.proyectos
        } else if let c = try? JSONDecoder().decode(Configuracion.self, from: Data(configuracionInicial.utf8)) {
            proyectos = c.proyectos
            avisar("proyectos.json tiene un error; uso los de fábrica")
        }
    }

    func editarProyectos() {
        NSWorkspace.shared.open(Rutas.proyectos)
    }

    func recargar() {
        cargarProyectos()
        refrescarPerfiles { [weak self] in
            guard let self else { return }
            if self.proyectos.contains(where: { !self.perfilesInstalados.contains($0.perfil) }) { self.instalarColores() }
            else { self.avisar("Proyectos recargados") }
        }
    }

    // MARK: Sondeo

    func sondear() {
        // Se asigna siempre a propósito: el aviso de SwiftUI cada 1,2 s también refresca la tarjeta «al frente»,
        // que depende de la ventana activa y no es @Published.
        accesibilidad = Ventanas.accesibilidad
        guard !sondeando else { return }
        sondeando = true
        Ventanero.compartido.leerProcesos {
            Terminal.ejecutar(Terminal.sondeo) { [weak self] r in
                guard let self else { return }
                self.sondeando = false
                let permiso = !r.error.contains("-1743")
                if permiso != self.permisoTerminal { self.permisoTerminal = permiso }
                self.aplicar(r.salida)
            }
        }
    }

    private var pronto: DispatchWorkItem?
    func sondearPronto() {
        pronto?.cancel()
        let t = DispatchWorkItem { [weak self] in self?.sondear() }
        pronto = t
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: t)
    }

    private func aplicar(_ texto: String) {
        var nuevas: [Sesion] = []
        var zPorVentana: [Int: Int] = [:]
        let ahora = Date()
        for linea in texto.split(separator: "\n") {
            let f = linea.split(separator: Character(Terminal.separador), omittingEmptySubsequences: false).map(String.init)
            guard f.count >= 9, let w = Int(f[0]), let ti = Int(f[1]) else { continue }
            if zPorVentana[w] == nil { zPorVentana[w] = zPorVentana.count }
            let b = f[6].split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
            let marco = b.count == 4 ? CGRect(x: b[0], y: b[1], width: b[2] - b[0], height: b[3] - b[1]) : .zero
            let s = Sesion(tty: f[2], ventana: w, pestana: ti, tituloCrudo: f[3], perfil: f[4],
                           procesos: f[5].split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) },
                           marco: marco, minimizada: f[7] == "true", seleccionada: f[8] == "true",
                           z: zPorVentana[w] ?? 0)
            nuevas.append(s)
        }
        nuevas += Ventanero.compartido.sesiones()
        for i in nuevas.indices {
            let s = nuevas[i]
            if let previo = registro[s.id], previo.0 == s.estado {
                nuevas[i].desde = previo.1
            } else {
                if let previo = registro[s.id], previo.0 == .trabajando, s.estado == .esperando,
                   ahora.timeIntervalSince(previo.1) > 6 {
                    avisarTermino(s)
                }
                registro[s.id] = (s.estado, ahora)
                nuevas[i].desde = ahora
            }
        }
        let vivos = Set(nuevas.map(\.id))
        registro = registro.filter { vivos.contains($0.key) }
        intentados = intentados.filter { t in nuevas.contains { $0.tty == t } }

        if nuevas != sesiones { sesiones = nuevas }
        for s in sesiones where s.propia != nil {
            Ventanero.compartido.ventana(s.propia)?.actualizar(desde: s, numero: numero(de: s))
        }
        autoasignar()

        let ventanas = Set(nuevas.filter { !$0.minimizada }.map(\.ventana)).count
        if autoOrden, ventanas != conteoVentanas, conteoVentanas != 0 { ordenar(ultimoModo) }
        conteoVentanas = ventanas
    }

    // MARK: Grupos y consultas

    func proyecto(de s: Sesion) -> Proyecto? {
        if let id = s.proyectoPropio { return proyectos.first { $0.id == id } }
        return proyectos.first { $0.perfil == s.perfil }
    }

    var grupos: [Grupo] {
        let orden: (Sesion, Sesion) -> Bool = { $0.tty < $1.tty }
        var res: [Grupo] = []
        for p in proyectos {
            let ss = sesiones.filter { proyecto(de: $0)?.id == p.id }.sorted(by: orden)
            if !ss.isEmpty { res.append(Grupo(proyecto: p, sesiones: ss)) }
        }
        let resto = sesiones.filter { proyecto(de: $0) == nil }.sorted(by: orden)
        if !resto.isEmpty { res.append(Grupo(proyecto: nil, sesiones: resto)) }
        return res
    }

    var ordenadas: [Sesion] { grupos.flatMap(\.sesiones) }

    func numero(de s: Sesion) -> Int? {
        ordenadas.firstIndex(of: s).map { $0 + 1 }
    }

    /// La pestaña visible de la ventana que está más adelante.
    var alFrente: Sesion? {
        if let v = Ventanero.compartido.activa { return sesiones.first { $0.propia == v.uid } }
        return sesiones.filter { $0.propia == nil && !$0.minimizada && $0.seleccionada }.min { $0.z < $1.z }
    }

    var trabajando: Int { sesiones.filter { $0.estado == .trabajando }.count }
    var esperando: Int { sesiones.filter { $0.estado == .esperando }.count }

    var resumen: String {
        let n = sesiones.count
        if n == 0 { return "Sin sesiones abiertas" }
        var partes = ["\(n) \(n == 1 ? "sesión" : "sesiones")"]
        if trabajando > 0 { partes.append("\(trabajando) trabajando") }
        if esperando > 0 { partes.append("\(esperando) esperan") }
        return partes.joined(separator: " · ")
    }

    // MARK: Clasificación y colores

    func clasificar(_ titulo: String) -> Proyecto? {
        let t = plegar(titulo)
        var mejor: (Proyecto, Int)?
        for p in proyectos {
            var n = 0
            for c in p.claves {
                let patron = "(?<![\\p{L}\\p{N}])" + NSRegularExpression.escapedPattern(for: plegar(c)) + "(?![\\p{L}\\p{N}])"
                if t.range(of: patron, options: .regularExpression) != nil { n += 1 }
            }
            if n > (mejor?.1 ?? 0) { mejor = (p, n) }
        }
        return mejor?.0
    }

    private func autoasignar() {
        for s in sesiones where s.propia == nil && s.esClaude && !s.perfil.hasPrefix("Cabina · ") && !intentados.contains(s.tty) {
            guard let p = clasificar(s.titulo), perfilesInstalados.contains(p.perfil) else { continue }
            intentados.insert(s.tty)
            asignar(s, p, silencioso: true)
        }
    }

    func asignar(_ s: Sesion, _ p: Proyecto?, silencioso: Bool = false) {
        if let v = Ventanero.compartido.ventana(s.propia) {
            if let p { v.cambiarProyecto(p); avisar("\(s.titulo) → \(p.nombre)") }
            return
        }
        intentados.insert(s.tty)
        let perfil = p?.perfil ?? "Clear Dark"
        Terminal.ejecutar(Terminal.asignar(s, perfil: perfil)) { [weak self] _ in
            self?.sondear()
            if !silencioso { self?.avisar(p.map { "\(s.titulo) → \($0.nombre)" } ?? "Color quitado") }
        }
    }

    func refrescarPerfiles(_ listo: (() -> Void)? = nil) {
        Terminal.ejecutar(Terminal.nombresPerfiles) { [weak self] r in
            self?.perfilesInstalados = Set(r.salida.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) })
            listo?()
        }
    }

    /// Importa en Terminal los perfiles que falten. Abrir un .terminal lo importa y abre una ventana
    /// de prueba; esas ventanas nuevas (solo con el shell) se cierran solas. Nunca toca las ventanas que ya existían.
    func instalarColores() {
        refrescarPerfiles { [weak self] in
            guard let self else { return }
            let faltan = self.proyectos.filter { !self.perfilesInstalados.contains($0.perfil) }
            guard !faltan.isEmpty else { self.avisar("Los colores ya están instalados"); return }
            Terminal.ejecutar(Terminal.listaVentanas) { antes in
                let previas = Set(Terminal.ventanasSoloShell(antes.salida, todas: true))
                for p in faltan {
                    guard let url = try? Perfiles.generar(p) else { continue }
                    let proc = Process()
                    proc.executableURL = URL(fileURLWithPath: "/usr/bin/open")
                    proc.arguments = ["-g", url.path]
                    try? proc.run()
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
                    Terminal.ejecutar(Terminal.listaVentanas) { despues in
                        let nuevas = Terminal.ventanasSoloShell(despues.salida, todas: false).filter { !previas.contains($0) }
                        Terminal.ejecutar(Terminal.cerrar(nuevas)) { [weak self] _ in
                            self?.refrescarPerfiles {
                                self?.avisar("Colores instalados en Terminal")
                                self?.sondear()
                            }
                        }
                    }
                }
            }
        }
    }

    // MARK: Acciones

    func enfocar(_ s: Sesion, listo: (() -> Void)? = nil) {
        if let v = Ventanero.compartido.ventana(s.propia) {
            if v.isMiniaturized { v.deminiaturize(nil) }
            NSApp.activate()
            v.makeKeyAndOrderFront(nil)
            listo?()
            return
        }
        Terminal.ejecutar(Terminal.enfocar(s)) { _ in listo?() }
    }

    func enfocar(numero n: Int) {
        let l = ordenadas
        guard n >= 1, n <= l.count else { return }
        if FocoProfundo.compartido.activo { FocoProfundo.compartido.enfocar(l[n - 1]) } else { enfocar(l[n - 1]) }
    }

    /// Mueve una sesión (propia o de Terminal.app) a un marco global (origen arriba-izquierda).
    func mover(_ s: Sesion, a destino: CGRect) {
        if let v = Ventanero.compartido.ventana(s.propia) { Ventanero.compartido.animar(v, a: destino); return }
        if Ventanas.accesibilidad, let (el, actual) = Ventanas.ax().first(where: { Ventanas.parecido($0.1, s.marco) }) {
            Ventanas.deslizar([(el, actual, destino)]) { [weak self] in self?.sondear() }
        } else {
            Terminal.ejecutar(Terminal.marcos([(s.ventana, destino)])) { [weak self] _ in self?.sondear() }
        }
    }

    @discardableResult
    func nueva(_ p: Proyecto, carpeta: String? = nil, texto: String? = nil) -> VentanaTerminal? {
        let ruta = carpeta ?? p.ruta
        var dir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: ruta, isDirectory: &dir), dir.boolValue else {
            avisar("No existe \(carpeta ?? p.carpeta)")
            return nil
        }
        // Primer pedido (desde el celular): va como argumento de claude, así llega apenas arranca.
        var orden = p.orden
        if let t = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty, orden.hasPrefix("claude") {
            orden += " '" + t.replacingOccurrences(of: "'", with: "'\\''") + "'"
        }
        let v = Ventanero.compartido.abrir(p, orden: orden, carpeta: ruta)
        sondearPronto()
        if autoOrden {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.ordenar(self?.ultimoModo ?? .cuadricula) }
        }
        return v
    }

    /// Proyecto al que pertenece una carpeta: el de ruta más larga que la contiene (nil si ninguno salvo la casa).
    func proyecto(deCarpeta ruta: String) -> Proyecto? {
        let r = (ruta as NSString).standardizingPath
        return proyectos
            .filter { $0.ruta != NSHomeDirectory() && (r == $0.ruta || r.hasPrefix($0.ruta + "/")) }
            .max { $0.ruta.count < $1.ruta.count }
    }

    /// Agrega un proyecto a ~/.ada/proyectos.json (desde el celular) y lo devuelve.
    func crearProyecto(nombre: String, color: String, carpeta: String) -> Proyecto? {
        let nom = nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !nom.isEmpty, color.range(of: "^#[0-9A-Fa-f]{6}$", options: .regularExpression) != nil else { return nil }
        var base = plegar(nom).replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
        base = base.trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        if base.isEmpty { base = "proyecto" }
        var id = base, n = 2
        while proyectos.contains(where: { $0.id == id }) { id = "\(base)-\(n)"; n += 1 }
        let casa = NSHomeDirectory()
        let c = carpeta.hasPrefix(casa) ? "~" + carpeta.dropFirst(casa.count) : carpeta
        let p = Proyecto(id: id, nombre: String(nom.prefix(24)), color: color.uppercased(), carpeta: c,
                         claves: [plegar(nom)], comando: nil, emblema: nil)
        guard let d = try? Data(contentsOf: Rutas.proyectos),
              var o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              var lista = o["proyectos"] as? [[String: Any]] else { return nil }
        lista.append(["id": p.id, "nombre": p.nombre, "color": p.color, "carpeta": p.carpeta, "claves": p.claves])
        o["proyectos"] = lista
        guard let nuevo = try? JSONSerialization.data(withJSONObject: o, options: [.prettyPrinted, .sortedKeys]),
              (try? nuevo.write(to: Rutas.proyectos, options: .atomic)) != nil else { return nil }
        cargarProyectos()
        avisar("Proyecto nuevo: \(p.nombre)")
        return proyectos.first { $0.id == id }
    }

    /// Nueva sesión del proyecto de la ventana activa (o de la última usada).
    func nuevaEnActivo() {
        let p = alFrente.flatMap { proyecto(de: $0) } ?? Ventanero.compartido.activa?.proyecto
            ?? proyectos.first { $0.id == "personal" } ?? proyectos.first
        if let p { nueva(p) }
    }

    /// Abre en ADA una sesión que vive en Terminal.app, con claude --resume en su misma carpeta
    /// (para elegir la conversación). La de Terminal se deja tal cual: la cierras tú cuando quieras.
    func continuarEnADA(_ s: Sesion) {
        let p = proyecto(de: s) ?? proyectos.first { $0.id == "personal" } ?? proyectos[0]
        let tty = s.tty.replacingOccurrences(of: "/dev/", with: "")
        DispatchQueue.global().async {
            var carpeta = NSHomeDirectory()
            let ps = Process(); ps.executableURL = URL(fileURLWithPath: "/bin/ps"); ps.arguments = ["-t", tty, "-o", "pid=,comm="]
            let o = Pipe(); ps.standardOutput = o; try? ps.run()
            let d = o.fileHandleForReading.readDataToEndOfFile(); ps.waitUntilExit()
            if let l = String(decoding: d, as: UTF8.self).split(separator: "\n").first(where: { $0.hasSuffix("claude") }),
               let pid = l.split(separator: " ").first {
                let ls = Process(); ls.executableURL = URL(fileURLWithPath: "/usr/sbin/lsof"); ls.arguments = ["-a", "-d", "cwd", "-p", String(pid), "-Fn"]
                let o2 = Pipe(); ls.standardOutput = o2; try? ls.run()
                let d2 = o2.fileHandleForReading.readDataToEndOfFile(); ls.waitUntilExit()
                if let n = String(decoding: d2, as: UTF8.self).split(separator: "\n").first(where: { $0.hasPrefix("n") }) { carpeta = String(n.dropFirst()) }
            }
            DispatchQueue.main.async {
                Ventanero.compartido.abrir(p, orden: Proyecto.claude(" --resume"), carpeta: carpeta)
                self.avisar("Elige la conversación «\(s.titulo)» en la lista")
            }
        }
    }

    func traerAlFrente(_ p: Proyecto) {
        for s in sesiones where s.propia != nil && proyecto(de: s)?.id == p.id {
            Ventanero.compartido.ventana(s.propia)?.orderFront(nil)
        }
        let ids = unicos(sesiones.filter { $0.propia == nil && $0.perfil == p.perfil }.map(\.ventana))
        Terminal.ejecutar(Terminal.alFrente(ids))
    }

    func mostrarCarpeta(_ p: Proyecto) {
        NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: p.ruta)])
    }

    /// Suelta archivos en una sesión: escribe las rutas en su línea de entrada (como arrastrar a Terminal, sin Shift).
    func adjuntar(_ urls: [URL], a s: Sesion) {
        guard !urls.isEmpty else { return }
        let texto = urls.map { escaparRuta($0.path) }.joined(separator: " ") + " "
        if let v = Ventanero.compartido.ventana(s.propia) {
            enfocar(s)
            v.terminal.escribir(texto)
            avisar(urls.count == 1 ? "\(urls[0].lastPathComponent) → \(s.titulo)" : "\(urls.count) archivos → \(s.titulo)")
            return
        }
        let pb = NSPasteboard.general
        guard Ventanas.accesibilidad else {
            pb.clearContents()
            pb.setString(texto, forType: .string)
            enfocar(s)
            avisar("Rutas copiadas: pega con ⌘V. Activa Accesibilidad para que ADA las pegue sola.")
            return
        }
        let previo = pb.string(forType: .string)
        pb.clearContents()
        pb.setString(texto, forType: .string)
        enfocar(s) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) {
                Ventanas.pegar()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) {
                    if let previo {
                        pb.clearContents()
                        pb.setString(previo, forType: .string)
                    }
                }
            }
        }
        let n = urls.count
        avisar(n == 1 ? "\(urls[0].lastPathComponent) → \(s.titulo)" : "\(n) archivos → \(s.titulo)")
    }

    // MARK: Orden de ventanas

    func ordenar(_ modo: Modo, proyecto: Proyecto? = nil) {
        ultimoModo = modo
        let enPantalla = Ventanas.visibles()
        // Una entrada por ventana (la pestaña visible), en el orden de ADA.
        var vistas: [Sesion] = []
        var usadas = Set<Int>()
        let fuente = ordenadas.sorted { a, b in a.seleccionada && !b.seleccionada }
        for s in ordenadas where !usadas.contains(s.ventana) {
            if let v = Ventanero.compartido.ventana(s.propia) {
                guard !s.minimizada, v.isOnActiveSpace, v.isVisible else { continue }
                if let p = proyecto, self.proyecto(de: s)?.id != p.id { continue }
                usadas.insert(s.ventana)
                vistas.append(s)
                continue
            }
            let representante = fuente.first { $0.ventana == s.ventana && $0.seleccionada && $0.propia == nil } ?? s
            guard !representante.minimizada else { continue }
            if let p = proyecto, representante.perfil != p.perfil, !sesiones.contains(where: { $0.propia == nil && $0.ventana == s.ventana && $0.perfil == p.perfil }) { continue }
            guard enPantalla.contains(where: { Ventanas.parecido($0, representante.marco) }) else { continue }
            usadas.insert(s.ventana)
            vistas.append(representante)
        }
        guard !vistas.isEmpty else { avisar("No hay ventanas de Terminal en este escritorio"); return }

        let area = areaDisponible()
        let destinos = Disposicion.calcular(modo, vistas: vistas, area: area, frente: alFrente?.ventana,
                                            grupoDe: { [weak self] s in
                                                guard let self, let p = self.proyecto(de: s) else { return 99 }
                                                return self.proyectos.firstIndex(of: p) ?? 99
                                            })

        for (s, destino) in destinos {
            if let v = Ventanero.compartido.ventana(s.propia) { Ventanero.compartido.animar(v, a: destino) }
        }
        let ajenas = destinos.filter { $0.0.propia == nil }
        if ajenas.isEmpty {
            if let proyecto { traerAlFrente(proyecto) }
            return
        }

        if Ventanas.accesibilidad {
            let ax = Ventanas.ax()
            var pares: [(AXUIElement, CGRect, CGRect)] = []
            var resto: [(Int, CGRect)] = []
            for (s, destino) in ajenas {
                if let (el, actual) = ax.first(where: { Ventanas.parecido($0.1, s.marco) }) {
                    pares.append((el, actual, destino))
                } else {
                    resto.append((s.ventana, destino))
                }
            }
            if !resto.isEmpty { Terminal.ejecutar(Terminal.marcos(resto)) }
            Ventanas.deslizar(pares) { [weak self] in self?.sondear() }
        } else {
            Terminal.ejecutar(Terminal.marcos(ajenas.map { ($0.0.ventana, $0.1) })) { [weak self] _ in self?.sondear() }
        }
        if let proyecto { traerAlFrente(proyecto) }
    }

    /// Pantalla de trabajo (origen arriba-izquierda), descontando el panel de ADA si está fijado en ella.
    func areaDisponible() -> CGRect {
        let raton = NSEvent.mouseLocation
        let panel = anchoPanel()
        let pantalla: NSScreen
        if !escondido, let panel, let p = NSScreen.screens.first(where: { $0.frame.intersects(panel) }) {
            pantalla = p
        } else {
            pantalla = NSScreen.screens.first { $0.frame.contains(raton) } ?? NSScreen.main ?? NSScreen.screens[0]
        }
        var v = pantalla.visibleFrame
        if !escondido, let panel, pantalla.frame.intersects(panel) {
            if lado == .izquierda {
                let derecha = panel.maxX + 4
                if derecha > v.minX, derecha < v.midX {
                    v.size.width -= (derecha - v.minX)
                    v.origin.x = derecha
                }
            } else {
                let arriba = panel.maxY + 4
                if arriba > v.minY, arriba < v.midY {
                    v.size.height -= (arriba - v.minY)
                    v.origin.y = arriba
                }
            }
        }
        return aGlobal(v.insetBy(dx: 10, dy: 10))
    }

    // MARK: Avisos

    func avisar(_ texto: String) {
        tareaAviso?.cancel()
        withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { aviso = texto }
        let t = DispatchWorkItem { [weak self] in
            withAnimation(.easeOut(duration: 0.25)) { self?.aviso = nil }
        }
        tareaAviso = t
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.2, execute: t)
    }

    private func avisarTermino(_ s: Sesion) {
        guard notificar else { return }
        if Terminal.alFrente, alFrente?.tty == s.tty { return }
        let c = UNMutableNotificationContent()
        c.title = (proyecto(de: s)?.nombre ?? "Claude") + " · tu turno"
        c.body = s.titulo
        c.sound = UNNotificationSound(named: UNNotificationSoundName("Glass"))
        c.userInfo = ["id": s.id]
        c.threadIdentifier = proyecto(de: s)?.id ?? "ada"
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
    }

    func enfocar(id: String) {
        if let s = sesiones.first(where: { $0.id == id }) { enfocar(s) }
    }
}

func unicos<T: Hashable>(_ l: [T]) -> [T] {
    var vistos = Set<T>()
    return l.filter { vistos.insert($0).inserted }
}

// MARK: - Disposiciones

enum Disposicion {
    static let espacio: CGFloat = 10

    static func calcular(_ modo: Modo, vistas: [Sesion], area: CGRect, frente: Int?,
                         grupoDe: (Sesion) -> Int) -> [(Sesion, CGRect)] {
        let n = vistas.count
        if n == 1 { return [(vistas[0], area)] }
        switch modo {
        case .columnas:
            return zip(vistas, columnas(area, n)).map { ($0, $1) }
        case .cuadricula:
            let cols = Int(ceil(sqrt(Double(n))))
            let filas = Int(ceil(Double(n) / Double(cols)))
            var res: [(Sesion, CGRect)] = []
            let altos = filasDe(area, filas)
            var i = 0
            for (f, fila) in altos.enumerated() {
                let enFila = f == filas - 1 ? n - i : cols
                for celda in columnas(fila, enFila) where i < n {
                    res.append((vistas[i], celda)); i += 1
                }
            }
            return res
        case .foco:
            let principal = vistas.first { $0.ventana == frente } ?? vistas[0]
            let otras = vistas.filter { $0.ventana != principal.ventana }
            let ancho = (area.width - espacio) * 0.62
            let izq = CGRect(x: area.minX, y: area.minY, width: ancho, height: area.height)
            let der = CGRect(x: izq.maxX + espacio, y: area.minY, width: area.width - ancho - espacio, height: area.height)
            return [(principal, izq)] + zip(otras, filasDe(der, otras.count)).map { ($0, $1) }
        case .proyectos:
            var orden: [Int] = []
            var porGrupo: [Int: [Sesion]] = [:]
            for s in vistas {
                let g = grupoDe(s)
                if porGrupo[g] == nil { orden.append(g) }
                porGrupo[g, default: []].append(s)
            }
            orden.sort()
            var res: [(Sesion, CGRect)] = []
            for (g, col) in zip(orden, columnas(area, orden.count)) {
                let ss = porGrupo[g] ?? []
                res += zip(ss, filasDe(col, ss.count)).map { ($0, $1) }
            }
            return res
        }
    }

    static func columnas(_ r: CGRect, _ n: Int) -> [CGRect] {
        guard n > 0 else { return [] }
        let w = (r.width - espacio * CGFloat(n - 1)) / CGFloat(n)
        return (0..<n).map { CGRect(x: r.minX + CGFloat($0) * (w + espacio), y: r.minY, width: w, height: r.height).integral }
    }

    static func filasDe(_ r: CGRect, _ n: Int) -> [CGRect] {
        guard n > 0 else { return [] }
        let h = (r.height - espacio * CGFloat(n - 1)) / CGFloat(n)
        return (0..<n).map { CGRect(x: r.minX, y: r.minY + CGFloat($0) * (h + espacio), width: r.width, height: h).integral }
    }
}
