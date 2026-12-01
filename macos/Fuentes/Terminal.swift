import AppKit
import ApplicationServices

/// Habla con Terminal.app por AppleScript (osascript en una cola propia para no trabar la interfaz).
enum Terminal {
    static let cola = DispatchQueue(label: "ada.osascript", qos: .userInitiated)
    static let separador = "\u{1F}"

    struct Resultado { let salida: String; let error: String }

    static func correr(_ fuente: String) -> Resultado {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        p.arguments = ["-"]
        let entrada = Pipe(), salida = Pipe(), error = Pipe()
        p.standardInput = entrada
        p.standardOutput = salida
        p.standardError = error
        do { try p.run() } catch { return Resultado(salida: "", error: "\(error)") }
        entrada.fileHandleForWriting.write(Data(fuente.utf8))
        try? entrada.fileHandleForWriting.close()
        let d = salida.fileHandleForReading.readDataToEndOfFile()
        let e = error.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        return Resultado(salida: String(decoding: d, as: UTF8.self), error: String(decoding: e, as: UTF8.self))
    }

    static func ejecutar(_ fuente: String, _ listo: ((Resultado) -> Void)? = nil) {
        cola.async {
            let r = correr(fuente)
            if let listo { DispatchQueue.main.async { listo(r) } }
        }
    }

    static func texto(_ s: String) -> String {
        "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }

    static var pid: pid_t? {
        NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.Terminal").first?.processIdentifier
    }

    static var alFrente: Bool {
        NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.apple.Terminal"
    }

    // MARK: Guiones

    static let sondeo = """
    set sep to character id 31
    set AppleScript's text item delimiters to ","
    set out to ""
    if application "Terminal" is not running then return ""
    tell application "Terminal"
      repeat with w in windows
        try
          set wid to id of w
          set b to bounds of w
          set mini to miniaturized of w
          set ti to 0
          repeat with t in tabs of w
            set ti to ti + 1
            set pr to (processes of t) as text
            set out to out & wid & sep & ti & sep & (tty of t) & sep & (custom title of t) & sep & (name of current settings of t) & sep & pr & sep & ((item 1 of b) as text) & "," & ((item 2 of b) as text) & "," & ((item 3 of b) as text) & "," & ((item 4 of b) as text) & sep & (mini as text) & sep & ((selected of t) as text) & linefeed
          end repeat
        end try
      end repeat
    end tell
    return out
    """

    static let nombresPerfiles = """
    set AppleScript's text item delimiters to linefeed
    tell application "Terminal" to return (name of every settings set) as text
    """

    static func enfocar(_ s: Sesion) -> String {
        """
        tell application "Terminal"
          set w to window id \(s.ventana)
          if miniaturized of w then set miniaturized of w to false
          set selected of tab \(s.pestana) of w to true
          set index of w to 1
          activate
        end tell
        """
    }

    static func asignar(_ s: Sesion, perfil: String) -> String {
        """
        tell application "Terminal"
          set current settings of tab \(s.pestana) of window id \(s.ventana) to settings set \(texto(perfil))
        end tell
        """
    }

    static func nueva(_ p: Proyecto) -> String {
        let orden = "cd \(comillasShell(p.ruta)) && clear && \(p.orden)"
        return """
        tell application "Terminal"
          set t to do script \(texto(orden))
          try
            set current settings of t to settings set \(texto(p.perfil))
          end try
          activate
        end tell
        """
    }

    /// Una línea por ventana: id, cantidad de pestañas y procesos de la primera.
    static let listaVentanas = """
    set sep to character id 31
    set AppleScript's text item delimiters to ","
    set out to ""
    tell application "Terminal"
      repeat with w in windows
        try
          set out to out & (id of w) & sep & (count of tabs of w) & sep & ((processes of tab 1 of w) as text) & linefeed
        end try
      end repeat
    end tell
    return out
    """

    /// Ids de ventanas. Con `todas` devuelve todas; si no, solo las de una pestaña que tienen nada más que el shell.
    static func ventanasSoloShell(_ salida: String, todas: Bool) -> [Int] {
        let shells: Set<String> = ["login", "-zsh", "zsh", "-bash", "bash"]
        return salida.split(separator: "\n").compactMap { l in
            let f = l.split(separator: Character(separador), omittingEmptySubsequences: false).map(String.init)
            guard f.count >= 3, let id = Int(f[0]) else { return nil }
            if todas { return id }
            let procesos = f[2].split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
            return f[1] == "1" && procesos.allSatisfy { shells.contains($0) } ? id : nil
        }
    }

    static func cerrar(_ ids: [Int]) -> String {
        var s = "tell application \"Terminal\"\n"
        for id in ids { s += "  try\n    close window id \(id)\n  end try\n" }
        return s + "end tell"
    }

    static func marcos(_ pares: [(Int, CGRect)]) -> String {
        var s = "tell application \"Terminal\"\n"
        for (id, r) in pares {
            s += "  try\n    set bounds of window id \(id) to {\(Int(r.minX)), \(Int(r.minY)), \(Int(r.maxX)), \(Int(r.maxY))}\n  end try\n"
        }
        return s + "end tell"
    }

    static func alFrente(_ ventanas: [Int]) -> String {
        var s = "tell application \"Terminal\"\n"
        for id in ventanas.reversed() { s += "  try\n    set index of window id \(id) to 1\n  end try\n" }
        return s + "  activate\nend tell"
    }
}

// MARK: - Ventanas reales (CoreGraphics y Accesibilidad)

enum Ventanas {
    /// Marcos (origen arriba-izquierda) de las ventanas de Terminal visibles en el escritorio actual, de adelante hacia atrás.
    static func visibles() -> [CGRect] {
        guard let pid = Terminal.pid,
              let info = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]
        else { return [] }
        return info.compactMap { d in
            guard (d[kCGWindowOwnerPID as String] as? Int).map(pid_t.init) == pid,
                  (d[kCGWindowLayer as String] as? Int) == 0,
                  let b = d[kCGWindowBounds as String] as? NSDictionary,
                  let r = CGRect(dictionaryRepresentation: b as CFDictionary),
                  r.width > 60, r.height > 60
            else { return nil }
            return r
        }
    }

    static func parecido(_ a: CGRect, _ b: CGRect, tolerancia: CGFloat = 4) -> Bool {
        abs(a.minX - b.minX) <= tolerancia && abs(a.minY - b.minY) <= tolerancia &&
            abs(a.width - b.width) <= tolerancia && abs(a.height - b.height) <= tolerancia
    }

    static var accesibilidad: Bool { AXIsProcessTrusted() }

    static func pedirAccesibilidad() {
        let opciones = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(opciones)
    }

    static func ax() -> [(AXUIElement, CGRect)] {
        guard let pid = Terminal.pid else { return [] }
        let app = AXUIElementCreateApplication(pid)
        var valor: CFTypeRef?
        guard AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &valor) == .success,
              let lista = valor as? [AXUIElement] else { return [] }
        return lista.compactMap { w in marco(w).map { (w, $0) } }
    }

    static func marco(_ w: AXUIElement) -> CGRect? {
        var p: CFTypeRef?, t: CFTypeRef?
        guard AXUIElementCopyAttributeValue(w, kAXPositionAttribute as CFString, &p) == .success,
              AXUIElementCopyAttributeValue(w, kAXSizeAttribute as CFString, &t) == .success,
              let pv = p, let tv = t else { return nil }
        var punto = CGPoint.zero, tam = CGSize.zero
        AXValueGetValue(pv as! AXValue, .cgPoint, &punto)
        AXValueGetValue(tv as! AXValue, .cgSize, &tam)
        return CGRect(origin: punto, size: tam)
    }

    static func mover(_ w: AXUIElement, a punto: CGPoint) {
        var p = punto
        if let v = AXValueCreate(.cgPoint, &p) { AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, v) }
    }

    static func redimensionar(_ w: AXUIElement, a tam: CGSize) {
        var t = tam
        if let v = AXValueCreate(.cgSize, &t) { AXUIElementSetAttributeValue(w, kAXSizeAttribute as CFString, v) }
    }

    /// Desliza las ventanas a su lugar y ajusta el tamaño una sola vez al final
    /// (cada cambio de tamaño obliga a Claude Code a redibujar, así que no se anima).
    static func deslizar(_ pares: [(AXUIElement, CGRect, CGRect)], duracion: Double = 0.34, listo: @escaping () -> Void) {
        let inicio = CACurrentMediaTime()
        // Si la ventana se achica, se achica primero para que no se salga de la pantalla al moverse.
        for (w, desde, hasta) in pares where hasta.width < desde.width || hasta.height < desde.height {
            redimensionar(w, a: CGSize(width: min(desde.width, hasta.width), height: min(desde.height, hasta.height)))
        }
        Timer.scheduledTimer(withTimeInterval: 1.0 / 120, repeats: true) { t in
            let x = min(1, (CACurrentMediaTime() - inicio) / duracion)
            let k = 1 - pow(1 - x, 4)
            for (w, desde, hasta) in pares {
                mover(w, a: CGPoint(x: desde.minX + (hasta.minX - desde.minX) * k,
                                    y: desde.minY + (hasta.minY - desde.minY) * k))
            }
            if x >= 1 {
                t.invalidate()
                for (w, _, hasta) in pares {
                    redimensionar(w, a: hasta.size)
                    mover(w, a: hasta.origin)
                }
                listo()
            }
        }
    }

    /// Pega el portapapeles en la app activa (⌘V).
    static func pegar() {
        let fuente = CGEventSource(stateID: .combinedSessionState)
        let abajo = CGEvent(keyboardEventSource: fuente, virtualKey: 9, keyDown: true)
        let arriba = CGEvent(keyboardEventSource: fuente, virtualKey: 9, keyDown: false)
        abajo?.flags = .maskCommand
        arriba?.flags = .maskCommand
        abajo?.post(tap: .cghidEventTap)
        arriba?.post(tap: .cghidEventTap)
    }
}
