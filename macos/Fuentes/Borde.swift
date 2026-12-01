import AppKit

enum LadoPanel: String { case izquierda, abajo }

/// Panel escondido en un borde (izquierdo o inferior): queda una franja de vidrio de 6 px; a medida que
/// el cursor se acerca al borde el panel asoma, y al tocar el borde sale completo, suave y sin rebote.
/// Solo funciona en el escritorio donde vive ADA.
@MainActor
final class Borde {
    let panel: NSPanel
    var escondible = false { didSet { objetivo = escondible ? 0 : 1; animar() } }
    var lado: LadoPanel = .izquierda { didSet { aplicar() } }

    private(set) var revelado: CGFloat = 1
    private var objetivo: CGFloat = 1
    private var reloj: Timer?
    private var monitores: [Any] = []

    static let asoma: CGFloat = 6      // px visibles cuando está escondido
    static let zona: CGFloat = 120     // distancia al borde donde el panel empieza a asomarse
    static let ancho: CGFloat = 296    // panel a la izquierda
    static let alto: CGFloat = 176     // panel abajo

    init(panel: NSPanel) {
        self.panel = panel
        let tipos: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDragged, .rightMouseDragged]
        if let g = NSEvent.addGlobalMonitorForEvents(matching: tipos, handler: { [weak self] _ in
            Task { @MainActor in self?.cursor(NSEvent.mouseLocation) }
        }) { monitores.append(g) }
        if let l = NSEvent.addLocalMonitorForEvents(matching: tipos, handler: { [weak self] e in
            Task { @MainActor in self?.cursor(NSEvent.mouseLocation) }
            return e
        }) { monitores.append(l) }
    }

    /// Pantalla elegida con «Llevar a la otra pantalla» (se recuerda entre aperturas). Si ya no está
    /// conectada, el panel vuelve a la pantalla en la que esté.
    var pantallaElegida: CGDirectDisplayID? = (UserDefaults.standard.object(forKey: "pantalla") as? NSNumber)?.uint32Value {
        didSet {
            if let id = pantallaElegida { UserDefaults.standard.set(NSNumber(value: id), forKey: "pantalla") }
            else { UserDefaults.standard.removeObject(forKey: "pantalla") }
        }
    }

    var pantalla: NSScreen? {
        if let id = pantallaElegida, let s = NSScreen.screens.first(where: { $0.idPantalla == id }) { return s }
        return panel.screen ?? NSScreen.main
    }

    /// Se llama al cambiar de pantalla, con la pantalla de antes y la nueva (para mover las terminales).
    var alCambiarPantalla: ((NSScreen, NSScreen) -> Void)?
    private var arrastrando = false
    var arrastrandoPanel: Bool { arrastrando }

    /// Pasa el panel (y con él todo ADA) a la pantalla siguiente, de izquierda a derecha.
    func llevarALaSiguientePantalla() {
        let pantallas = NSScreen.screens.sorted { $0.frame.minX < $1.frame.minX }
        guard pantallas.count > 1 else { return }
        let actual = pantallas.firstIndex { $0.idPantalla == pantalla?.idPantalla } ?? 0
        llevar(a: pantallas[(actual + 1) % pantallas.count])
    }

    func llevar(a destino: NSScreen) {
        let origen = pantalla
        pantallaElegida = destino.idPantalla
        aplicar()
        if let origen, origen.idPantalla != destino.idPantalla { alCambiarPantalla?(origen, destino) }
    }

    /// El panel se arrastra desde cualquier parte sin botones; al soltarlo se pega al borde de la
    /// pantalla donde quedó el cursor, y las terminales de ADA se van con él.
    func empezarArrastre() { arrastrando = true; objetivo = 1; revelado = 1 }
    func terminarArrastre() {
        guard arrastrando else { return }
        arrastrando = false
        let raton = NSEvent.mouseLocation
        if let s = NSScreen.screens.first(where: { $0.frame.contains(raton) }), s.idPantalla != pantalla?.idPantalla {
            llevar(a: s)
        } else {
            aplicar()
        }
    }

    private func cursor(_ p: NSPoint) {
        guard !arrastrando else { return }
        guard escondible, let s = pantalla else { return }
        guard panel.isOnActiveSpace, s.frame.contains(p) else {
            if objetivo != 0 { objetivo = 0; animar() }
            return
        }
        let v = s.visibleFrame
        let d: CGFloat, enRango: Bool, sobrePanel: Bool
        switch lado {
        case .izquierda:
            d = p.x - s.frame.minX
            enRango = p.y >= v.minY && p.y <= v.maxY
            sobrePanel = p.x <= panel.frame.maxX + 36
        case .abajo:
            d = p.y - s.frame.minY
            enRango = p.x >= v.minX && p.x <= v.maxX
            sobrePanel = p.y <= panel.frame.maxY + 36
        }
        var nuevo: CGFloat
        if revelado > 0.9 && objetivo == 1 {
            nuevo = sobrePanel ? 1 : 0
        } else if d <= 2 && enRango {
            nuevo = 1
        } else if d < Borde.zona && enRango {
            let k = 1 - d / Borde.zona
            nuevo = 0.2 * k * k
        } else {
            nuevo = 0
        }
        if abs(nuevo - objetivo) > 0.002 { objetivo = nuevo; animar() }
    }

    func mostrarYa() { objetivo = 1; animar() }
    func esconderYa() { objetivo = 0; animar() }

    private func animar() {
        guard reloj == nil else { return }
        reloj = Timer.scheduledTimer(withTimeInterval: 1.0 / 120, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.paso() }
        }
    }

    private func paso() {
        // Acercamiento exponencial: rápido al inicio, frena hasta detenerse, sin rebote.
        let k: CGFloat = objetivo > revelado ? 0.11 : 0.13
        revelado += (objetivo - revelado) * k
        if abs(objetivo - revelado) < 0.0015 {
            revelado = objetivo
            reloj?.invalidate()
            reloj = nil
        }
        aplicar()
    }

    /// Marco del panel abierto del todo (para descontarlo del área de trabajo).
    func marcoAbierto() -> NSRect? {
        guard let v = pantalla?.visibleFrame else { return nil }
        switch lado {
        case .izquierda: return NSRect(x: v.minX + 10, y: v.minY + 10, width: Borde.ancho, height: v.height - 20)
        case .abajo: return NSRect(x: v.minX + 10, y: v.minY + 10, width: v.width - 20, height: Borde.alto)
        }
    }

    func aplicar() {
        guard !arrastrando else { return }
        guard let s = pantalla, var m = marcoAbierto() else { return }
        switch lado {
        case .izquierda:
            let cerrado = s.frame.minX - m.width + Borde.asoma
            m.origin.x = cerrado + (m.minX - cerrado) * revelado
        case .abajo:
            let cerrado = s.frame.minY - m.height + Borde.asoma
            m.origin.y = cerrado + (m.minY - cerrado) * revelado
        }
        panel.setFrame(m, display: true)
        panel.alphaValue = 0.55 + 0.45 * min(1, max(0, revelado * 1.6))
    }
}

extension NSScreen {
    var idPantalla: CGDirectDisplayID? {
        (deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
    }
}
