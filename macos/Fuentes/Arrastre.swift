import AppKit
import SwiftUI
import UniformTypeIdentifiers

/// Cuando se empieza a arrastrar un archivo desde cualquier app, ADA pone una zona de soltado
/// sobre cada ventana de Terminal visible. Al soltar, la ruta se escribe en esa sesión (sin mantener Shift).
@MainActor
final class Arrastre {
    static let compartido = Arrastre()

    private var base = NSPasteboard(name: .drag).changeCount
    private var capas: [NSPanel] = []
    private var cerrando = false

    func arrancar() {
        Timer.scheduledTimer(withTimeInterval: 0.07, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tic() }
        }
    }

    private func tic() {
        let pb = NSPasteboard(name: .drag)
        let presionado = NSEvent.pressedMouseButtons & 1 != 0
        if !presionado {
            base = pb.changeCount
            if !capas.isEmpty && !cerrando {
                cerrando = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in self?.ocultar() }
            }
            return
        }
        guard capas.isEmpty, pb.changeCount != base else { return }
        base = pb.changeCount
        let tipos = pb.types ?? []
        guard tipos.contains(.fileURL), Estado.compartido.zonasArrastre else { return }
        mostrar()
    }

    private func mostrar() {
        let e = Estado.compartido
        let enPantalla = Ventanas.visibles()
        // Una zona por ventana visible (su pestaña al frente), de atrás hacia adelante.
        var porVentana: [Int: Sesion] = [:]
        for s in e.sesiones where !s.minimizada && s.seleccionada { porVentana[s.ventana] = s }
        let lista = porVentana.values
            .filter { s in enPantalla.contains { Ventanas.parecido($0, s.marco) } }
            .sorted { $0.z > $1.z }
        guard !lista.isEmpty else { return }
        e.arrastrando = true
        for s in lista {
            let marco = aCocoa(s.marco)
            let capa = CapaSoltar(contentRect: marco, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
            capa.level = .floating
            capa.backgroundColor = .clear
            capa.isOpaque = false
            capa.hasShadow = false
            capa.collectionBehavior = [.fullScreenAuxiliary, .transient, .ignoresCycle]
            capa.appearance = NSAppearance(named: .darkAqua)
            capa.contentView = NSHostingView(rootView: ZonaSoltar(sesion: s, proyecto: e.proyecto(de: s)) { [weak self] urls in
                e.adjuntar(urls, a: s)
                self?.ocultar()
            })
            capa.alphaValue = 0
            capa.orderFrontRegardless()
            NSAnimationContext.runAnimationGroup { c in
                c.duration = 0.16
                capa.animator().alphaValue = 1
            }
            capas.append(capa)
        }
    }

    func ocultar() {
        cerrando = false
        Estado.compartido.arrastrando = false
        let viejas = capas
        capas = []
        NSAnimationContext.runAnimationGroup({ c in
            c.duration = 0.14
            for v in viejas { v.animator().alphaValue = 0 }
        }, completionHandler: {
            Task { @MainActor in for v in viejas { v.orderOut(nil) } }
        })
    }
}

final class CapaSoltar: NSPanel {
    override var canBecomeKey: Bool { false }
}

struct ZonaSoltar: View {
    let sesion: Sesion
    let proyecto: Proyecto?
    let soltar: ([URL]) -> Void
    @Local private var encima = false

    var tinte: Color { proyecto?.tinte ?? Color(white: 0.8) }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(tinte.opacity(encima ? 0.20 : 0.07))
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(tinte.opacity(encima ? 0.95 : 0.45), style: StrokeStyle(lineWidth: encima ? 2 : 1.2, dash: encima ? [] : [7, 6]))
            VStack(spacing: 8) {
                Image(systemName: "arrow.down.doc")
                    .font(.system(size: 22, weight: .medium))
                    .foregroundStyle(tinte)
                Text(proyecto?.nombre ?? "Terminal")
                    .font(.system(size: 11, weight: .semibold)).tracking(0.8)
                    .foregroundStyle(tinte)
                Text(sesion.titulo)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundStyle(.white)
                    .lineLimit(2).multilineTextAlignment(.center)
            }
            .padding(.horizontal, 22).padding(.vertical, 16)
            .frame(maxWidth: 320)
            .vidrio(radio: 18)
            .scaleEffect(encima ? 1.04 : 1)
        }
        .padding(3)
        .animation(.spring(response: 0.28, dampingFraction: 0.8), value: encima)
        .onDrop(of: [UTType.fileURL], isTargeted: $encima) { proveedores in
            cargarURLs(proveedores, soltar)
            return true
        }
    }
}

func cargarURLs(_ proveedores: [NSItemProvider], _ listo: @escaping ([URL]) -> Void) {
    let grupo = DispatchGroup()
    let candado = NSLock()
    var urls: [(Int, URL)] = []
    for (i, p) in proveedores.enumerated() where p.canLoadObject(ofClass: URL.self) {
        grupo.enter()
        _ = p.loadObject(ofClass: URL.self) { url, _ in
            if let url { candado.lock(); urls.append((i, url)); candado.unlock() }
            grupo.leave()
        }
    }
    grupo.notify(queue: .main) { listo(urls.sorted { $0.0 < $1.0 }.map(\.1)) }
}
