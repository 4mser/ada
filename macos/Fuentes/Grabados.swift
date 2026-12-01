import AppKit
import WebKit

// MARK: - Mascotas grabadas
//
// Dibujar la mascota en vivo (SVG con desenfoques en WebKit) costaba ~10–17 % de un núcleo por ventana.
// Ahora cada mascota se graba UNA vez por tipo y color, con el mismo emblema.html y un reloj virtual,
// en mini bucles por expresión (esperando = feliz, trabajando = pensativa, durmiendo = dormida) más la
// sorpresa al terminar. Después ADA solo reproduce esos cuadros con Core Animation.
// Las grabaciones quedan en ~/.ada/grabados/ y se rehacen solas si cambia algún archivo de emblemas/.

enum Clip: String, CaseIterable {
    case esperando, trabajando, durmiendo, sorpresa
}

/// Cuadros listos para Core Animation, por clip. `bucle` indica si el clip se repite sin fin.
final class Grabacion {
    static let fps = 30.0
    let cuadros: [Clip: [CGImage]]
    init(cuadros: [Clip: [CGImage]]) { self.cuadros = cuadros }

    /// Lorenz graba un solo bucle; trabajando lo recorre más rápido.
    var velocidadTrabajando = 1.0

    func clip(_ c: Clip) -> [CGImage] { cuadros[c] ?? cuadros[.esperando] ?? [] }
    func velocidad(_ c: Clip) -> Double { c == .trabajando && cuadros[.trabajando] == nil ? velocidadTrabajando : 1 }
    static func bucle(_ c: Clip) -> Bool { c != .sorpresa }
}

struct ClaveEmblema: Hashable {
    let tipo: String, color: String, logo: String

    var carpeta: String {
        let c = color.replacingOccurrences(of: "#", with: "")
        let l = logo.replacingOccurrences(of: ".", with: "_")
        return "\(tipo)-\(c)\(l.isEmpty ? "" : "-" + l)-\(Grabados.version)"
    }
    /// Tipos que se dibujan con el emblema y se pueden grabar.
    var grabable: Bool { ["nova", "ambar", "lorenz", "logo"].contains(tipo) }
}

@MainActor
final class Grabados {
    static let compartido = Grabados()

    private var listas: [ClaveEmblema: Grabacion] = [:]
    private var pendientes: [ClaveEmblema: [(Grabacion) -> Void]] = [:]
    private var cola: [ClaveEmblema] = []
    private var grabando = false

    nonisolated static let base = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent(".ada/grabados")
    nonisolated static let emblemas = Bundle.main.resourceURL?.appendingPathComponent("emblemas")

    /// Huella de todos los archivos de emblemas/: si cambia la mascota, cambia la carpeta y se vuelve a grabar.
    nonisolated static let version: String = {
        var h: UInt64 = 0xcbf29ce484222325
        let fm = FileManager.default
        guard let dir = emblemas, let nombres = try? fm.contentsOfDirectory(atPath: dir.path) else { return "0" }
        for n in nombres.sorted() {
            for b in Array(n.utf8) + Array((try? Data(contentsOf: dir.appendingPathComponent(n))) ?? Data()) {
                h = (h ^ UInt64(b)) &* 0x100000001b3
            }
        }
        return String(h & 0xffff_ffff, radix: 36) + "g5"
    }()

    /// Entrega la grabación (de memoria, del disco o grabándola). `listo` se llama en el hilo principal.
    func pedir(_ k: ClaveEmblema, _ listo: @escaping (Grabacion) -> Void) {
        guard k.grabable else { return }
        if let g = listas[k] { listo(g); return }
        if pendientes[k] != nil { pendientes[k]!.append(listo); return }
        pendientes[k] = [listo]
        let dir = Self.base.appendingPathComponent(k.carpeta)
        DispatchQueue.global(qos: .utility).async {
            let g = Self.cargar(dir)
            DispatchQueue.main.async {
                if let g { self.entregar(k, g) } else { self.cola.append(k); self.siguiente() }
            }
        }
    }

    private func entregar(_ k: ClaveEmblema, _ g: Grabacion) {
        listas[k] = g
        for f in pendientes.removeValue(forKey: k) ?? [] { f(g) }
    }

    private func siguiente() {
        guard !grabando, !cola.isEmpty else { return }
        grabando = true
        let k = cola.removeFirst()
        let g = Grabador(clave: k) { [weak self] tiras in
            guard let self else { return }
            let dir = Self.base.appendingPathComponent(k.carpeta)
            DispatchQueue.global(qos: .utility).async {
                if let tiras { Self.guardar(tiras, en: dir) }
                let g = Self.cargar(dir)
                DispatchQueue.main.async {
                    self.grabando = false
                    if let g { self.entregar(k, g) } else { self.pendientes[k] = nil }   // se queda en vivo
                    self.siguiente()
                }
            }
        }
        g.empezar()
    }

    // MARK: Disco: una tira PNG vertical por clip

    nonisolated static func guardar(_ tiras: [Clip: [CGImage]], en dir: URL) {
        let fm = FileManager.default
        let tmp = dir.deletingLastPathComponent().appendingPathComponent(".tmp-" + UUID().uuidString)
        try? fm.createDirectory(at: tmp, withIntermediateDirectories: true)
        for (clip, cuadros) in tiras {
            guard let w = cuadros.first?.width, let h = cuadros.first?.height,
                  let ctx = CGContext(data: nil, width: w, height: h * cuadros.count, bitsPerComponent: 8, bytesPerRow: 0,
                                      space: cuadros.first?.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)!,
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { continue }
            for (i, c) in cuadros.enumerated() {   // el cuadro 0 arriba
                ctx.draw(c, in: CGRect(x: 0, y: h * (cuadros.count - 1 - i), width: w, height: h))
            }
            guard let img = ctx.makeImage() else { continue }
            let rep = NSBitmapImageRep(cgImage: img)
            try? rep.representation(using: .png, properties: [:])?.write(to: tmp.appendingPathComponent("\(clip.rawValue)-\(cuadros.count).png"))
        }
        try? fm.removeItem(at: dir)
        try? fm.moveItem(at: tmp, to: dir)
    }

    nonisolated static func cargar(_ dir: URL) -> Grabacion? {
        guard let nombres = try? FileManager.default.contentsOfDirectory(atPath: dir.path) else { return nil }
        var cuadros: [Clip: [CGImage]] = [:]
        for n in nombres where n.hasSuffix(".png") {
            let partes = n.dropLast(4).split(separator: "-")
            guard partes.count == 2, let clip = Clip(rawValue: String(partes[0])), let total = Int(partes[1]), total > 0,
                  let src = CGImageSourceCreateWithURL(dir.appendingPathComponent(n) as CFURL, nil),
                  let tira = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
            else { continue }
            let h = tira.height / total
            cuadros[clip] = (0..<total).compactMap { tira.cropping(to: CGRect(x: 0, y: $0 * h, width: tira.width, height: h)) }
        }
        guard cuadros[.esperando]?.isEmpty == false else { return nil }
        // Portadas para el celular: el primer cuadro de cada expresión (el puente las entrega a la app).
        for (clip, c) in cuadros {
            let destino = dir.appendingPathComponent("portada-\(clip.rawValue).png")
            if FileManager.default.fileExists(atPath: destino.path) { continue }
            let i = clip == .sorpresa ? c.count - 1 : 0
            try? NSBitmapImageRep(cgImage: c[i]).representation(using: .png, properties: [:])?.write(to: destino)
        }
        let g = Grabacion(cuadros: cuadros)
        if dir.lastPathComponent.hasPrefix("lorenz-") { g.velocidadTrabajando = 7.0 / 3.0 }
        return g
    }
}

// MARK: - Grabador: emblema.html con reloj virtual en una ventana fuera de pantalla

@MainActor
final class Grabador: NSObject, WKNavigationDelegate {
    let clave: ClaveEmblema
    let listo: ([Clip: [CGImage]]?) -> Void
    private var ventana: NSPanel?
    private var web: WKWebView?
    private var propio: Grabador?   // se mantiene vivo mientras graba

    /// Reloj y azar deterministas: cada __avanzar(4) dibuja exactamente un cuadro (30 por segundo, como en vivo).
    static let reloj = """
    (() => {
      let ahora = 1000, cola = [], semilla = 12345;
      performance.now = () => ahora;
      Math.random = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
      window.requestAnimationFrame = (f) => { cola.push(f); return cola.length; };
      window.__avanzar = (n) => { for (let i = 0; i < n; i++) { ahora += 1000 / 120; const c = cola; cola = []; for (const f of c) f(ahora); } };
    })();
    """

    init(clave: ClaveEmblema, listo: @escaping ([Clip: [CGImage]]?) -> Void) {
        self.clave = clave
        self.listo = listo
    }

    func empezar() {
        guard let dir = Grabados.emblemas else { listo(nil); return }
        propio = self
        let c = WKWebViewConfiguration()
        c.userContentController.addUserScript(WKUserScript(source: Self.reloj, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let p = NSPanel(contentRect: NSRect(x: -20000, y: -20000, width: 64, height: 64),
                        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.isOpaque = false
        p.backgroundColor = .clear
        p.ignoresMouseEvents = true
        p.isReleasedWhenClosed = false
        let w = WKWebView(frame: NSRect(x: 0, y: 0, width: 64, height: 64), configuration: c)
        w.setValue(false, forKey: "drawsBackground")
        w.navigationDelegate = self
        p.contentView = w
        p.orderFrontRegardless()
        ventana = p
        web = w
        w.loadFileURL(dir.appendingPathComponent("emblema.html"), allowingReadAccessTo: dir)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { await grabar() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { terminar(nil) }

    private func terminar(_ r: [Clip: [CGImage]]?) {
        ventana?.orderOut(nil)
        ventana?.close()
        web = nil
        ventana = nil
        listo(r)
        propio = nil
    }

    private func js(_ s: String) async { _ = try? await web?.evaluateJavaScript(s) }

    private func cuadro() async -> CGImage? {
        guard let web else { return nil }
        let cfg = WKSnapshotConfiguration()
        cfg.afterScreenUpdates = true
        guard let img = try? await web.takeSnapshot(configuration: cfg) else { return nil }
        return img.cgImage(forProposedRect: nil, context: nil, hints: nil)
    }

    /// Avanza `previos` cuadros sin grabar y graba `n` cuadros.
    private func tramo(previos: Int, n: Int) async -> [CGImage]? {
        if previos > 0 { await js("__avanzar(\(previos * 4))") }
        var r: [CGImage] = []
        for _ in 0..<n {
            await js("__avanzar(4)")
            guard let c = await cuadro() else { return nil }
            r.append(c)
        }
        return r
    }

    /// Graba hasta `maximo + k` cuadros, busca entre `minimo` y `maximo` el cuadro más parecido al inicio
    /// (forma y movimiento: compara 3 cuadros seguidos) y ahí cierra el bucle, fundiendo k cuadros.
    /// Así la unión cae donde la mascota ya está casi igual y no se ve un fantasma.
    private func bucle(previos: Int, minimo: Int, maximo: Int, k: Int) async -> [CGImage]? {
        guard let r = await tramo(previos: previos, n: maximo + k) else { return nil }
        let mini = r.map(Self.miniatura)
        var n = maximo, mejor = Double.infinity
        for j in minimo...maximo {
            var d = 0.0
            for o in 0..<3 { d += Self.distancia(mini[j + o], mini[o]) }
            if d < mejor { mejor = d; n = j }
        }
        var res = Array(r[0..<n])
        for i in 0..<k { res[i] = Self.mezcla(r[n + i], r[i], Double(i + 1) / Double(k + 1)) ?? r[i] }
        return res
    }

    /// 32×32 premultiplicado, para comparar cuadros rápido.
    static func miniatura(_ i: CGImage) -> [UInt8] {
        var d = [UInt8](repeating: 0, count: 32 * 32 * 4)
        if let c = CGContext(data: &d, width: 32, height: 32, bitsPerComponent: 8, bytesPerRow: 128,
                             space: i.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)!,
                             bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) {
            c.interpolationQuality = .medium
            c.draw(i, in: CGRect(x: 0, y: 0, width: 32, height: 32))
        }
        return d
    }

    static func distancia(_ a: [UInt8], _ b: [UInt8]) -> Double {
        var s = 0.0
        for i in 0..<a.count { let x = Double(a[i]) - Double(b[i]); s += x * x }
        return s
    }

    /// Graba cuadros llamando a una función del ayudante por cuadro.
    private func cuadros(_ n: Int, _ llamada: (Int) -> String) async -> [CGImage]? {
        var r: [CGImage] = []
        r.reserveCapacity(n)
        for i in 0..<n {
            await js(llamada(i))
            guard let c = await cuadro() else { return nil }
            r.append(c)
        }
        return r
    }

    private func numero(_ s: String) async -> Int {
        let r = try? await web?.evaluateJavaScript(s)
        return (r as? NSNumber)?.intValue ?? 0
    }

    private func grabar() async {
        let k = clave
        guard let dir = Grabados.emblemas,
              let ayudante = try? String(contentsOf: dir.appendingPathComponent("grabador.js"), encoding: .utf8) else { terminar(nil); return }
        await js(ayudante)
        await js("cab({tipo:'\(k.tipo)',logo:'\(k.logo)',color:'\(k.color)',estado:'esperando'})")
        var tiras: [Clip: [CGImage]] = [:]
        switch k.tipo {
        case "logo":
            // Solo flota: su período es 2π/1,1 s ≈ 171 cuadros.
            guard let e = await bucle(previos: 10, minimo: 168, maximo: 174, k: 4) else { terminar(nil); return }
            tiras[.esperando] = e
        case "lorenz":
            // Órbita cerrada de ~25 s esperando (3 puntos por cuadro) y dos vueltas trabajando (7 por cuadro).
            let P = await numero("__planLorenz(2100, 2700)")
            guard P > 900 else { terminar(nil); return }
            // Trabajando se reproduce la misma órbita a 7/3 de velocidad (7 puntos por cuadro en vez de 3, como en vivo).
            let ne = P / 3
            guard let e = await cuadros(ne, { "__cuadroLorenz(\($0), 3, \(ne))" }) else { terminar(nil); return }
            tiras[.esperando] = e
        default:
            let t0 = 200.0
            for (clip, estado, meta) in [(Clip.esperando, "esperando", "feliz"), (.durmiendo, "durmiendo", "dormida"),
                                         (.trabajando, "trabajando", "pensativa")] {
                await js("cab({estado:'\(estado)'})")
                let n = await numero("__planBucle('\(meta)', \(t0), 210, 300, 40)")
                guard n > 0, let c = await cuadros(n, { "__cuadroBucle(\($0))" }) else { terminar(nil); return }
                tiras[clip] = c
            }
            // Sorpresa (4,5 s): termina justo en el cuadro anterior al inicio del bucle feliz (t0).
            await js("cab({estado:'esperando'})")
            let l = await numero("__planSorpresa(\(t0), 135)")
            guard let s = await cuadros(l, { "__cuadroSorpresa(\($0))" }) else { terminar(nil); return }
            tiras[.sorpresa] = s
        }
        terminar(tiras)
    }

    /// a·(1−t) + b·t píxel a píxel (premultiplicado).
    static func mezcla(_ a: CGImage, _ b: CGImage, _ t: Double) -> CGImage? {
        let w = a.width, h = a.height
        guard b.width == w, b.height == h else { return nil }
        let espacio = a.colorSpace ?? CGColorSpace(name: CGColorSpace.sRGB)!   // el de la pantalla: sin conversiones
        func px(_ i: CGImage) -> [UInt8]? {
            var d = [UInt8](repeating: 0, count: w * h * 4)
            guard let c = CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                                    space: espacio,
                                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
            c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
            return d
        }
        guard let pa = px(a), let pb = px(b) else { return nil }
        var o = [UInt8](repeating: 0, count: w * h * 4)
        for i in 0..<o.count { o[i] = UInt8((Double(pa[i]) * (1 - t) + Double(pb[i]) * t).rounded()) }
        return o.withUnsafeMutableBytes { p in
            CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                      space: espacio,
                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
        }
    }
}
