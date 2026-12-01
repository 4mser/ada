import AppKit
import SwiftUI
import Carbon.HIToolbox
import UserNotifications

@main
enum Principal {
    static func main() {
        let app = NSApplication.shared
        let delegado = Delegado()
        app.delegate = delegado
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegado) { app.run() }
    }
}

@MainActor
final class Delegado: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate, NSMenuDelegate {
    var panel: PanelADA!
    var borde: Borde!
    var barra: NSStatusItem!
    private var barraMostrada = -1
    var menuBarra = NSMenu()

    func applicationDidFinishLaunching(_ n: Notification) {
        let e = Estado.compartido
        NSApp.mainMenu = MenuPrincipal.crear()

        panel = PanelADA()
        borde = Borde(panel: panel)
        panel.borde = borde
        borde.alCambiarPantalla = { origen, destino in Ventanero.compartido.mudar(de: origen, a: destino) }
        e.alternarPanel = { [weak self] in self?.alternarBorde() }
        e.otraPantalla = { [weak self] in
            guard let self else { return }
            if !self.panel.isVisible { self.panel.orderFrontRegardless() }
            self.borde.llevarALaSiguientePantalla()
        }
        e.alCambiarFijado = { [weak self] in self?.ajustarPanel() }
        e.anchoPanel = { [weak self] in
            guard let self, let p = self.panel, p.isVisible, !e.escondido else { return nil }
            return self.borde.marcoAbierto() ?? p.frame
        }
        ajustarPanel(primeraVez: true)
        borde.lado = e.lado
        borde.escondible = e.escondido
        borde.aplicar()
        panel.orderFrontRegardless()

        e.arrancar()
        Ventanero.compartido.arrancar()
        Arrastre.compartido.arrancar()
        Remoto.compartido.arrancar()

        barra = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        barra.button?.image = NSImage(systemSymbolName: "rectangle.3.group", accessibilityDescription: "ADA")
        menuBarra.delegate = self
        barra.menu = menuBarra
        Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.actualizarBarra() }
        }

        let nc = UNUserNotificationCenter.current()
        nc.delegate = self
        nc.requestAuthorization(options: [.alert, .sound]) { _, _ in }

        Atajos.instalar()
        // Dentro de ADA: ⌘⇧ + tecla (atajo local, no le quita nada a otras apps: ⌘⇧3/4/5, VS Code, Chrome, Finder).
        // Desde cualquier app: ⌘⌥ + tecla (global), y además ⌃⌥ por compatibilidad.
        let principales: [(Int, () -> Void)] = [
            (kVK_ANSI_P, { [weak self] in self?.alternarBorde() }),
            (kVK_ANSI_M, { e.otraPantalla?() }),
            (kVK_ANSI_O, { e.ordenar(e.ultimoModo) }),
            (kVK_ANSI_N, { e.nuevaEnActivo() }),
            (kVK_ANSI_D, { FocoProfundo.compartido.alternar() }),
            (kVK_ANSI_A, { HojaAtajos.compartido.alternar() }),
            (kVK_ANSI_C, { e.ordenar(.columnas) }),
            (kVK_ANSI_G, { e.ordenar(.cuadricula) }),
            (kVK_ANSI_F, { e.ordenar(.foco) }),
            (kVK_ANSI_Y, { e.ordenar(.proyectos) }),
        ]
        let numeros = [kVK_ANSI_1, kVK_ANSI_2, kVK_ANSI_3, kVK_ANSI_4, kVK_ANSI_5, kVK_ANSI_6, kVK_ANSI_7, kVK_ANSI_8, kVK_ANSI_9]
        let todos = principales + numeros.enumerated().map { i, k in (k, { e.enfocar(numero: i + 1) }) }
        Atajos.locales = Dictionary(todos.map { (UInt16($0.0), $0.1) }, uniquingKeysWith: { a, _ in a })
        Atajos.instalarLocales()

        for (base, mods) in [(0, UInt32(cmdKey | optionKey)), (100, UInt32(controlKey | optionKey))] {
            Atajos.registrar(UInt32(base + 1), tecla: UInt32(base == 0 ? kVK_ANSI_P : kVK_Space), mods: mods) { [weak self] in self?.alternarBorde() }
            Atajos.registrar(UInt32(base + 2), tecla: UInt32(kVK_ANSI_O), mods: mods) { e.ordenar(e.ultimoModo) }
            Atajos.registrar(UInt32(base + 3), tecla: UInt32(kVK_ANSI_N), mods: mods) { e.nuevaEnActivo() }
            if base == 0 {
                Atajos.registrar(40, tecla: UInt32(kVK_ANSI_D), mods: mods) { FocoProfundo.compartido.alternar() }
                Atajos.registrar(41, tecla: UInt32(kVK_ANSI_A), mods: mods) { HojaAtajos.compartido.alternar() }
                Atajos.registrar(42, tecla: UInt32(kVK_ANSI_M), mods: mods) { e.otraPantalla?() }
                let modos: [(Modo, Int)] = [(.columnas, kVK_ANSI_C), (.cuadricula, kVK_ANSI_G), (.foco, kVK_ANSI_F), (.proyectos, kVK_ANSI_Y)]
                for (j, (modo, tecla)) in modos.enumerated() {
                    Atajos.registrar(UInt32(30 + j), tecla: UInt32(tecla), mods: mods) { e.ordenar(modo) }
                }
            }
            for (i, k) in numeros.enumerated() {
                Atajos.registrar(UInt32(base + 10 + i), tecla: UInt32(k), mods: mods) { e.enfocar(numero: i + 1) }
            }
        }

        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.ajustarPanel() }
        }
    }

    // MARK: Panel

    /// ⌘⌥P: alterna entre panel fijo y escondido en el borde.
    func alternarBorde() {
        let e = Estado.compartido
        if !panel.isVisible { panel.orderFrontRegardless() }
        e.escondido.toggle()
    }

    /// ⌘⌥H: oculta o muestra el panel del todo.
    func alternarVisible() {
        if panel.isVisible { panel.orderOut(nil) } else { ajustarPanel(); panel.orderFrontRegardless() }
    }

    func ajustarPanel(primeraVez: Bool = false) {
        let e = Estado.compartido
        panel.level = .floating          // siempre encima de las terminales (solo en su escritorio)
        if primeraVez {
            let raton = NSEvent.mouseLocation
            if let s = NSScreen.screens.first(where: { $0.frame.contains(raton) }) ?? NSScreen.main {
                panel.setFrame(NSRect(x: s.visibleFrame.minX + 10, y: s.visibleFrame.minY + 10, width: 296, height: s.visibleFrame.height - 20), display: false)
            }
        }
        guard let borde else { return }
        if borde.lado != e.lado { borde.lado = e.lado }
        if borde.escondible != e.escondido { borde.escondible = e.escondido }
        borde.aplicar()
    }

    // MARK: Barra de menús

    func actualizarBarra() {
        let n = Estado.compartido.trabajando
        if n == barraMostrada { return }   // cada 1,5 s: solo se redibuja el ícono si cambió
        barraMostrada = n
        barra.button?.image = NSImage(systemSymbolName: n > 0 ? "rectangle.3.group.fill" : "rectangle.3.group", accessibilityDescription: "ADA")
        barra.button?.title = n > 0 ? " \(n)" : ""
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        let e = Estado.compartido
        menu.removeAllItems()
        menu.addItem(Accion.item(e.escondido ? "Fijar el panel" : "Esconder el panel en el borde", "⌘⇧P") { [weak self] in self?.alternarBorde() })
        menu.addItem(.separator())
        for g in e.grupos {
            menu.addItem(NSMenuItem.sectionHeader(title: g.proyecto?.nombre ?? "Sin proyecto"))
            for s in g.sesiones {
                let marca = s.estado == .trabajando ? "◐  " : (s.estado == .esperando ? "○  " : "    ")
                menu.addItem(Accion.item(marca + s.titulo) { e.enfocar(s) })
            }
        }
        menu.addItem(.separator())
        let nueva = NSMenuItem(title: "Nueva sesión", action: nil, keyEquivalent: "")
        let sub = NSMenu()
        for p in e.proyectos { sub.addItem(Accion.item(p.nombre) { e.nueva(p) }) }
        nueva.submenu = sub
        menu.addItem(nueva)
        let ordenar = NSMenuItem(title: "Ordenar", action: nil, keyEquivalent: "")
        let sub2 = NSMenu()
        for m in Modo.allCases { sub2.addItem(Accion.item("\(m.nombre)   \(m.atajo)") { e.ordenar(m) }) }
        ordenar.submenu = sub2
        menu.addItem(ordenar)
        menu.addItem(Accion.item(FocoProfundo.compartido.activo ? "Salir del foco profundo" : "Foco profundo   ⌘⇧D") { FocoProfundo.compartido.alternar() })
        menu.addItem(Accion.item("Atajos de teclado   ⌘⇧A") { HojaAtajos.compartido.alternar() })
        menu.addItem(Accion.item("Vincular celular…") { Remoto.compartido.pedirVinculo() })
        menu.addItem(.separator())
        menu.addItem(Accion.item("Salir de ADA") { NSApp.terminate(nil) })
    }

    // MARK: Ciclo de vida

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        let vivas = Ventanero.compartido.sesiones()
        guard !vivas.isEmpty else { return .terminateNow }
        let a = NSAlert()
        a.messageText = "Hay \(vivas.count) \(vivas.count == 1 ? "sesión abierta" : "sesiones abiertas") en ADA"
        a.informativeText = "Al salir se cierran y se cortan las conversaciones en curso (se pueden retomar con claude --resume)."
        a.addButton(withTitle: "Salir igual")
        a.addButton(withTitle: "Cancelar")
        NSApp.activate()
        return a.runModal() == .alertFirstButtonReturn ? .terminateNow : .terminateCancel
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !panel.isVisible { panel.orderFrontRegardless() }
        borde.mostrarYa()
        return false
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        let e = Estado.compartido
        for url in urls where ["ada", "cabina"].contains(url.scheme ?? "") {
            let partes = url.pathComponents.filter { $0 != "/" }
            switch url.host {
            case "nueva":
                if let id = partes.first, let p = e.proyectos.first(where: { $0.id == id || plegar($0.nombre) == plegar(id) }) {
                    e.nueva(p)
                } else {
                    e.avisar("No conozco el proyecto «\(partes.first ?? "")»")
                }
            case "reanudar":
                // ada://reanudar/<proyecto>/<id de sesión de Claude>: retoma esa conversación en su proyecto.
                guard partes.count == 2, let p = e.proyectos.first(where: { $0.id == partes[0] }),
                      partes[1].allSatisfy({ $0.isHexDigit || $0 == "-" }) else {
                    e.avisar("No pude reanudar «\(partes.joined(separator: "/"))»"); continue
                }
                Ventanero.compartido.abrir(p, orden: Proyecto.claude(" --resume \(partes[1])"))
            case "ordenar": e.ordenar(Modo(rawValue: partes.first ?? "") ?? e.ultimoModo)
            case "ocultar": if !e.escondido { e.escondido = true }
            case "fijar": if e.escondido { e.escondido = false }
            case "alternar": alternarBorde()
            default:
                if !panel.isVisible { panel.orderFrontRegardless() }
                borde.mostrarYa()
            }
        }
    }

    nonisolated func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification,
                                            withCompletionHandler listo: @escaping (UNNotificationPresentationOptions) -> Void) {
        listo([.banner, .sound])
    }

    nonisolated func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse,
                                            withCompletionHandler listo: @escaping () -> Void) {
        let id = r.notification.request.content.userInfo["id"] as? String
        Task { @MainActor in if let id { Estado.compartido.enfocar(id: id) } }
        listo()
    }
}

// MARK: - Panel lateral

final class PanelADA: NSPanel {
    override var canBecomeKey: Bool { true }
    weak var borde: Borde?
    private var inicioArrastre: (raton: NSPoint, origen: NSPoint)?

    // Arrastrar el panel a otra pantalla: se toma desde cualquier zona sin botón (los botones y listas
    // siguen recibiendo su clic porque solo se mueve si el cursor se desplaza más de 6 px).
    override func sendEvent(_ ev: NSEvent) {
        switch ev.type {
        case .leftMouseDown:
            inicioArrastre = (NSEvent.mouseLocation, frame.origin)
        case .leftMouseDragged:
            if let ini = inicioArrastre {
                let r = NSEvent.mouseLocation
                let dx = r.x - ini.raton.x, dy = r.y - ini.raton.y
                if borde?.arrastrandoPanel == true || hypot(dx, dy) > 6 && enZonaDeArrastre(ev) {
                    if borde?.arrastrandoPanel != true { borde?.empezarArrastre() }
                    setFrameOrigin(NSPoint(x: ini.origen.x + dx, y: ini.origen.y + dy))
                    return
                }
            }
        case .leftMouseUp:
            inicioArrastre = nil
            if borde?.arrastrandoPanel == true { borde?.terminarArrastre(); return }
        default: break
        }
        super.sendEvent(ev)
    }

    /// Solo la cabecera (marca ADA, arriba) sirve de asa, para no robarle el arrastre a la lista de sesiones.
    private func enZonaDeArrastre(_ ev: NSEvent) -> Bool {
        guard let ini = inicioArrastre else { return false }
        let local = ini.raton.y - frame.minY
        return local > frame.height - 70
    }

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 296, height: 720),
                   styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: false)
        isFloatingPanel = true
        level = .floating
        backgroundColor = .clear
        isOpaque = false
        hasShadow = true
        hidesOnDeactivate = false
        becomesKeyOnlyIfNeeded = true
        // Vive solo en su escritorio: no sigue a otros escritorios ni a apps en pantalla completa.
        collectionBehavior = [.managed, .participatesInCycle]
        appearance = NSAppearance(named: .darkAqua)
        let vista = NSHostingView(rootView: Raiz().environmentObject(Estado.compartido))
        vista.sizingOptions = []          // el contenido no estira el panel más allá de la pantalla
        vista.wantsLayer = true
        vista.layer?.backgroundColor = .clear
        contentView = vista
    }
}

// MARK: - Menú principal

final class Accion: NSObject {
    let bloque: () -> Void
    init(_ b: @escaping () -> Void) { bloque = b }
    @objc func correr() { bloque() }

    nonisolated(unsafe) static var vivas: [Accion] = []

    static func item(_ titulo: String, _ atajo: String = "", _ bloque: @escaping () -> Void) -> NSMenuItem {
        let a = Accion(bloque)
        vivas.append(a)
        if vivas.count > 400 { vivas.removeFirst(200) }
        let i = NSMenuItem(title: atajo.isEmpty ? titulo : "\(titulo)", action: #selector(Accion.correr), keyEquivalent: "")
        i.target = a
        return i
    }
}

@MainActor
enum MenuPrincipal {
    static func crear() -> NSMenu {
        let e = Estado.compartido
        let m = NSMenu()

        let app = NSMenu()
        app.addItem(withTitle: "Acerca de ADA", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Ocultar ADA", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Salir de ADA", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        agregar(m, "ADA", app)

        let archivo = NSMenu()
        let nueva = Accion.item("Nueva sesión del mismo proyecto") { e.nuevaEnActivo() }
        nueva.keyEquivalent = "t"
        archivo.addItem(nueva)
        let otra = Accion.item("Nueva sesión del mismo proyecto") { e.nuevaEnActivo() }
        otra.keyEquivalent = "n"
        otra.isAlternate = false
        otra.isHidden = true
        archivo.addItem(otra)
        let por = NSMenuItem(title: "Nueva sesión de", action: nil, keyEquivalent: "")
        let sub = NSMenu()
        for p in e.proyectos { sub.addItem(Accion.item(p.nombre) { e.nueva(p) }) }
        por.submenu = sub
        archivo.addItem(por)
        archivo.addItem(.separator())
        archivo.addItem(withTitle: "Cerrar", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        agregar(m, "Archivo", archivo)

        let edicion = NSMenu()
        edicion.addItem(withTitle: "Copiar", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edicion.addItem(withTitle: "Pegar", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edicion.addItem(withTitle: "Seleccionar todo", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        agregar(m, "Edición", edicion)

        let ver = NSMenu()
        let mas = Accion.item("Letra más grande") { Ventanero.compartido.activa?.ajustarLetra(1) }
        mas.keyEquivalent = "+"
        ver.addItem(mas)
        let menos = Accion.item("Letra más chica") { Ventanero.compartido.activa?.ajustarLetra(-1) }
        menos.keyEquivalent = "-"
        ver.addItem(menos)
        let real = Accion.item("Tamaño normal") { Ventanero.compartido.activa?.ajustarLetra(0) }
        real.keyEquivalent = "0"
        ver.addItem(real)
        ver.addItem(.separator())
        ver.addItem(Accion.item("Esconder o fijar el panel   ⌘⇧P") { e.alternarPanel?() })
        ver.addItem(Accion.item("Panel a la izquierda") { e.lado = .izquierda })
        ver.addItem(Accion.item("Panel abajo") { e.lado = .abajo })
        ver.addItem(Accion.item("Llevar el panel a la otra pantalla   ⌘⇧M") { e.otraPantalla?() })
        ver.addItem(.separator())
        ver.addItem(Accion.item("Atajos de teclado   ⌘⇧A") { HojaAtajos.compartido.alternar() })
        ver.addItem(.separator())
        ver.addItem(Accion.item("Vincular celular…") { Remoto.compartido.pedirVinculo() })
        ver.addItem(Accion.item("Desvincular todos los celulares") { Remoto.compartido.desvincular() })
        agregar(m, "Ver", ver)

        let ventana = NSMenu()
        for modo in Modo.allCases { ventana.addItem(Accion.item("Ordenar: \(modo.nombre)   \(modo.atajo)") { e.ordenar(modo) }) }
        ventana.addItem(Accion.item("Foco profundo   ⌘⇧D") { FocoProfundo.compartido.alternar() })
        ventana.addItem(.separator())
        ventana.addItem(withTitle: "Minimizar", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        ventana.addItem(withTitle: "Pantalla completa", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        ventana.items.last?.keyEquivalentModifierMask = [.command, .control]
        agregar(m, "Ventana", ventana)
        NSApp.windowsMenu = ventana
        return m
    }

    private static func agregar(_ m: NSMenu, _ titulo: String, _ sub: NSMenu) {
        sub.title = titulo
        let i = NSMenuItem(title: titulo, action: nil, keyEquivalent: "")
        i.submenu = sub
        m.addItem(i)
    }
}

// MARK: - Atajos globales (Carbon, sin permisos extra)

enum Atajos {
    nonisolated(unsafe) static var acciones: [UInt32: () -> Void] = [:]
    nonisolated(unsafe) static var refs: [EventHotKeyRef?] = []
    nonisolated(unsafe) static var registro: [String] = []
    /// Atajos ⌘⇧ + tecla que solo valen con ADA al frente (código de tecla → acción).
    nonisolated(unsafe) static var locales: [UInt16: () -> Void] = [:]
    nonisolated(unsafe) static var monitorLocal: Any?

    static func instalarLocales() {
        guard monitorLocal == nil else { return }
        monitorLocal = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { ev in
            let mods = ev.modifierFlags.intersection([.command, .shift, .option, .control])
            guard mods == [.command, .shift], let accion = locales[ev.keyCode] else { return ev }
            if !ev.isARepeat { accion() }
            return nil   // consumido: no llega al terminal ni al menú
        }
    }

    static func instalar() {
        var tipo = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, evento, _ in
            var hk = EventHotKeyID()
            GetEventParameter(evento, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID),
                              nil, MemoryLayout<EventHotKeyID>.size, nil, &hk)
            let id = hk.id
            Atajos.registro.append("pulsado \(id)")
            try? Atajos.registro.joined(separator: "\n").write(toFile: NSHomeDirectory() + "/.ada/atajos.log", atomically: true, encoding: .utf8)
            DispatchQueue.main.async { Atajos.acciones[id]?() }
            return noErr
        }, 1, &tipo, nil, nil)
    }

    static func registrar(_ id: UInt32, tecla: UInt32, mods: UInt32, _ accion: @escaping () -> Void) {
        acciones[id] = accion
        var ref: EventHotKeyRef?
        let hk = EventHotKeyID(signature: OSType(0x4341_4249), id: id)
        let r = RegisterEventHotKey(tecla, mods, hk, GetApplicationEventTarget(), 0, &ref)
        refs.append(ref)
        registro.append("atajo \(id) tecla \(tecla) mods \(mods) -> \(r)")
        try? registro.joined(separator: "\n").write(toFile: NSHomeDirectory() + "/.ada/atajos.log", atomically: true, encoding: .utf8)
    }
}
