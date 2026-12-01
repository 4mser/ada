import AppKit

/// Genera un perfil de Terminal (.terminal) por proyecto a partir de «Clear Dark»:
/// misma letra y colores ANSI, fondo teñido con el color del proyecto, translúcido y con desenfoque.
enum Perfiles {
    static let opacidad = 0.80
    static let desenfoque = 0.62
    static let base: (Double, Double, Double) = (0.043, 0.047, 0.063)

    static func archivo(_ p: Proyecto) -> URL {
        Rutas.perfiles.appendingPathComponent("\(p.perfil).terminal")
    }

    static func fondo(_ p: Proyecto) -> (Double, Double, Double) {
        let (r, g, b) = rgb(p.color)
        let t = 0.17
        return (base.0 + (r - base.0) * t, base.1 + (g - base.1) * t, base.2 + (b - base.2) * t)
    }

    static func generar(_ p: Proyecto) throws -> URL {
        let ajustes = CFPreferencesCopyAppValue("Window Settings" as CFString, "com.apple.Terminal" as CFString) as? [String: Any]
        var d = (ajustes?["Clear Dark"] as? [String: Any]) ?? [:]
        let (r, g, b) = rgb(p.color)
        let f = fondo(p)
        d["name"] = p.perfil
        d["type"] = "Window Settings"
        d["ProfileCurrentVersion"] = 2.09
        d["BackgroundColor"] = try color(f.0, f.1, f.2, opacidad)
        d["CursorColor"] = try color(r, g, b, 1)
        d["SelectionColor"] = try color(r, g, b, 0.30)
        d["BackgroundBlur"] = desenfoque
        d["BackgroundSettingsForInactiveWindows"] = false
        d["ShowActiveProcessInTitle"] = false
        d["ShowWindowSettingsNameInTitle"] = false
        try FileManager.default.createDirectory(at: Rutas.perfiles, withIntermediateDirectories: true)
        let datos = try PropertyListSerialization.data(fromPropertyList: d, format: .xml, options: 0)
        let url = archivo(p)
        try datos.write(to: url)
        return url
    }

    static func color(_ r: Double, _ g: Double, _ b: Double, _ a: Double) throws -> Data {
        try NSKeyedArchiver.archivedData(withRootObject: NSColor(srgbRed: r, green: g, blue: b, alpha: a), requiringSecureCoding: false)
    }
}
