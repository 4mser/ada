import AppKit
import SwiftUI

/// Foco profundo: la sesión elegida queda grande al centro y todo lo demás se difumina detrás de un
/// telón de vidrio oscuro con la luz del proyecto. Abajo, una franja con las otras sesiones para saltar.
@MainActor
final class FocoProfundo: ObservableObject {
    static let compartido = FocoProfundo()

    @Published private(set) var activo = false
    @Published private(set) var actual: Sesion?
    private var telon: NSWindow?
    private var guardados: [String: CGRect] = [:]
    private var estabaEscondido = false
    private var pantalla: NSScreen?

    func alternar() {
        if activo { salir() } else { entrar(Estado.compartido.alFrente ?? Estado.compartido.ordenadas.first) }
    }

    func entrar(_ s: Sesion?) {
        let e = Estado.compartido
        guard let s else { e.avisar("No hay sesiones para enfocar"); return }
        activo = true
        estabaEscondido = e.escondido
        if !e.escondido { e.escondido = true }
        let centro = aCocoa(s.marco)
        pantalla = NSScreen.screens.first { $0.frame.contains(NSPoint(x: centro.midX, y: centro.midY)) } ?? NSScreen.main

        let t = NSWindow(contentRect: pantalla?.frame ?? .zero, styleMask: [.borderless], backing: .buffered, defer: false)
        t.backgroundColor = .clear
        t.isOpaque = false
        t.hasShadow = false
        t.level = .normal
        t.collectionBehavior = [.managed, .ignoresCycle]
        t.isReleasedWhenClosed = false
        t.appearance = NSAppearance(named: .darkAqua)
        let fondo = NSVisualEffectView()
        fondo.material = .fullScreenUI
        fondo.blendingMode = .behindWindow
        fondo.state = .active
        let vista = NSHostingView(rootView: VistaTelon().environmentObject(self).environmentObject(e))
        vista.sizingOptions = []
        vista.frame = fondo.bounds
        vista.autoresizingMask = [.width, .height]
        fondo.addSubview(vista)
        t.contentView = fondo
        t.alphaValue = 0
        t.orderFront(nil)
        telon = t
        NSAnimationContext.runAnimationGroup { c in
            c.duration = 0.35
            t.animator().alphaValue = 1
        }
        enfocar(s)
    }

    func enfocar(_ s: Sesion) {
        guard activo else { Estado.compartido.enfocar(s); return }
        let e = Estado.compartido
        if let a = actual, a.id != s.id, let r = guardados[a.id] { e.mover(a, a: r) }
        if guardados[s.id] == nil { guardados[s.id] = s.marco }
        actual = s
        if let v = pantalla?.visibleFrame {
            let w = min(1320, v.width * 0.68), h = (v.height - 96) * 0.94
            let destino = NSRect(x: v.midX - w / 2, y: v.minY + 84 + ((v.height - 96) - h) / 2, width: w, height: h)
            e.mover(s, a: aGlobal(destino))
        }
        e.enfocar(s) { [weak self] in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { self?.ponerTelonDebajo(de: s) }
        }
    }

    /// El telón queda justo debajo de la ventana enfocada: encima de todo lo demás, incluidas las otras terminales.
    private func ponerTelonDebajo(de s: Sesion) {
        guard let t = telon else { return }
        let numero = Ventanero.compartido.ventana(s.propia)?.windowNumber ?? s.ventana
        t.order(.below, relativeTo: numero)
    }

    func salir() {
        guard activo else { return }
        let e = Estado.compartido
        if let a = actual, let r = guardados[a.id] {
            let viva = e.sesiones.first { $0.id == a.id } ?? a
            e.mover(viva, a: r)
        }
        actual = nil
        guardados = [:]
        activo = false
        if let t = telon {
            NSAnimationContext.runAnimationGroup({ c in
                c.duration = 0.3
                t.animator().alphaValue = 0
            }, completionHandler: {
                Task { @MainActor in t.orderOut(nil) }
            })
        }
        telon = nil
        if !estabaEscondido { e.escondido = false }
    }
}

struct VistaTelon: View {
    @EnvironmentObject var f: FocoProfundo
    @EnvironmentObject var e: Estado

    var tinte: Color { f.actual.flatMap { e.proyecto(de: $0) }?.tinte ?? Color(white: 0.6) }
    var otras: [Sesion] { e.ordenadas.filter { $0.id != f.actual?.id } }

    var body: some View {
        ZStack {
            Color.black.opacity(0.42)
            RadialGradient(colors: [tinte.opacity(0.22), .clear], center: .center, startRadius: 40, endRadius: 900)
            Color.clear.contentShape(Rectangle()).onTapGesture { f.salir() }
            VStack {
                Spacer()
                HStack(spacing: 10) {
                    ForEach(otras) { s in
                        FichaFoco(sesion: s, proyecto: e.proyecto(de: s)) { f.enfocar(s) }
                    }
                }
                .padding(8)
                .vidrio(radio: 20)
                Text("⌘⇧D o clic en el fondo para salir del foco profundo")
                    .font(.system(size: 10.5, weight: .medium)).foregroundStyle(.white.opacity(0.35))
                    .padding(.top, 8).padding(.bottom, 14)
            }
        }
        .ignoresSafeArea()
        .animation(.easeOut(duration: 0.4), value: f.actual?.id)
        .environment(\.colorScheme, .dark)
    }
}

struct FichaFoco: View {
    let sesion: Sesion
    let proyecto: Proyecto?
    let accion: () -> Void
    @Local private var encima = false

    var body: some View {
        Button(action: accion) {
            HStack(spacing: 8) {
                Circle().fill(proyecto?.tinte ?? .gray).frame(width: 7, height: 7)
                VStack(alignment: .leading, spacing: 2) {
                    Text(proyecto?.nombre.uppercased() ?? "TERMINAL").font(.system(size: 9, weight: .bold)).tracking(1)
                        .foregroundStyle(proyecto?.tinte ?? .gray)
                    Text(sesion.titulo).font(.system(size: 11.5, weight: .medium)).lineLimit(1).foregroundStyle(.white.opacity(0.85))
                }
                PuntoEstado(estado: sesion.estado, tinte: proyecto?.tinte ?? .gray)
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: 220, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 13, style: .continuous).fill(.white.opacity(encima ? 0.12 : 0.05)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { encima = $0 }
        .animation(.easeOut(duration: 0.12), value: encima)
    }
}

// MARK: - Hoja de atajos

@MainActor
final class HojaAtajos {
    static let compartido = HojaAtajos()
    private var panel: PanelHoja?

    func alternar() {
        if let p = panel, p.isVisible { cerrar(); return }
        let p = panel ?? PanelHoja()
        panel = p
        let raton = NSEvent.mouseLocation
        let s = NSScreen.screens.first { $0.frame.contains(raton) } ?? NSScreen.main
        if let v = s?.visibleFrame {
            p.setFrame(NSRect(x: v.midX - 300, y: v.midY - 385, width: 600, height: 770), display: true)
        }
        p.alphaValue = 0
        p.makeKeyAndOrderFront(nil)
        NSAnimationContext.runAnimationGroup { c in
            c.duration = 0.18
            p.animator().alphaValue = 1
        }
    }

    func cerrar() {
        guard let p = panel else { return }
        NSAnimationContext.runAnimationGroup({ c in
            c.duration = 0.14
            p.animator().alphaValue = 0
        }, completionHandler: { Task { @MainActor in p.orderOut(nil) } })
    }
}

final class PanelHoja: NSPanel {
    override var canBecomeKey: Bool { true }

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 600, height: 770), styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: false)
        level = .modalPanel
        backgroundColor = .clear
        isOpaque = false
        hasShadow = true
        isMovableByWindowBackground = true
        collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .transient]
        appearance = NSAppearance(named: .darkAqua)
        let v = NSHostingView(rootView: VistaAtajos())
        v.sizingOptions = []
        contentView = v
    }

    override func cancelOperation(_ sender: Any?) { HojaAtajos.compartido.cerrar() }
    override func resignKey() {
        super.resignKey()
        Task { @MainActor in HojaAtajos.compartido.cerrar() }
    }
}

struct VistaAtajos: View {
    let grupos: [(String, [(String, String)])] = [
        ("Panel y sesiones", [
            ("⌘⇧P", "Esconder o fijar el panel"),
            ("⌘⇧M", "Llevar el panel a la otra pantalla"),
            ("⌘⇧N", "Nueva sesión del mismo proyecto"),
            ("⌘⇧1 – 9", "Ir a la sesión 1 a 9"),
            ("⌘⇧A", "Mostrar esta lista"),
        ]),
        ("Ordenar ventanas", [
            ("⌘⇧C", "Columnas"),
            ("⌘⇧G", "Cuadrícula"),
            ("⌘⇧F", "Foco: una grande y el resto al lado"),
            ("⌘⇧Y", "Por proyecto"),
            ("⌘⇧O", "Repetir el último orden"),
            ("⌘⇧D", "Foco profundo: la sesión al centro, el resto difuminado"),
        ]),
        ("Dentro de una ventana de ADA", [
            ("⌘T", "Nueva sesión del mismo proyecto"),
            ("⌘W", "Cerrar la sesión"),
            ("⌘+  ⌘−  ⌘0", "Letra más grande, más chica, normal"),
            ("⌃⌘F", "Pantalla completa"),
            ("Arrastrar", "Soltar un archivo escribe su ruta, sin Shift"),
        ]),
        ("Desde otras apps", [
            ("⌘⌥ + la misma tecla", "Funciona aunque ADA no esté al frente"),
        ]),
        ("Desde cualquier terminal", [
            ("ada nova", "Nueva sesión de un proyecto"),
            ("ada ocultar · fijar", "Esconder o fijar el panel"),
            ("ada ordenar foco", "Ordenar con un modo"),
        ]),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Text("Atajos de ADA").font(.system(size: 20, weight: .semibold, design: .rounded))
                Spacer()
                Text("esc para cerrar").font(.system(size: 11)).foregroundStyle(.tertiary)
            }
            ForEach(grupos, id: \.0) { g in
                VStack(alignment: .leading, spacing: 7) {
                    Text(g.0.uppercased()).font(.system(size: 10, weight: .semibold)).tracking(1).foregroundStyle(.secondary)
                    ForEach(g.1, id: \.0) { a in
                        HStack(spacing: 12) {
                            Tecla(texto: a.0).frame(width: 150, alignment: .leading)
                            Text(a.1).font(.system(size: 12.5)).foregroundStyle(.primary.opacity(0.85))
                            Spacer(minLength: 0)
                        }
                    }
                }
            }
        }
        .padding(26)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .vidrio(radio: 28)
        .environment(\.colorScheme, .dark)
    }
}

struct Tecla: View {
    let texto: String
    var body: some View {
        Text(texto)
            .font(.system(size: 11.5, weight: .semibold, design: texto.hasPrefix("ada ") ? .monospaced : .rounded))
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background(RoundedRectangle(cornerRadius: 7, style: .continuous).fill(.white.opacity(0.09)))
            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(.white.opacity(0.12), lineWidth: 0.5))
    }
}
