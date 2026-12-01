import AppKit
import SwiftUI

// MARK: - Proyectos

struct Proyecto: Codable, Identifiable, Hashable {
    var id: String
    var nombre: String
    var color: String
    var carpeta: String
    var claves: [String]
    var comando: String?
    /// nova | ambar | lorenz | logo:archivo.png
    var emblema: String?

    var perfil: String { "Cabina · \(nombre)" }
    var emblemaEfectivo: String {
        if let emblema { return emblema }
        switch id {
        case "nova": return "nova"
        case "bn": return "logo:bn.png"
        case "ambar": return "ambar"
        default: return "lorenz"
        }
    }
    var tinte: Color { Color(hex: color) }
    var ruta: String { (carpeta as NSString).expandingTildeInPath }
    var orden: String { comando ?? Proyecto.claude() }

    /// `claude` con el modo de permisos elegido (por defecto «auto»: no pregunta a cada rato; bloquea solo lo riesgoso).
    static func claude(_ extra: String = "") -> String {
        let m = UserDefaults.standard.string(forKey: "modoPermisos") ?? "auto"
        return "claude" + (m == "manual" ? "" : " --permission-mode \(m)") + extra
    }
}

struct Configuracion: Codable {
    var proyectos: [Proyecto]
}

enum Rutas {
    static let base = URL(fileURLWithPath: ("~/.ada" as NSString).expandingTildeInPath)
    static let proyectos = base.appendingPathComponent("proyectos.json")
    static let perfiles = base.appendingPathComponent("perfiles")
}

// MARK: - Sesiones de Terminal

enum EstadoSesion: Equatable {
    case trabajando, esperando, terminal

    var texto: String {
        switch self {
        case .trabajando: return "Trabajando"
        case .esperando: return "Tu turno"
        case .terminal: return "Terminal"
        }
    }
}

struct Sesion: Identifiable, Equatable {
    let tty: String
    let ventana: Int
    let pestana: Int
    let tituloCrudo: String
    let perfil: String
    let procesos: [String]
    /// Marco en coordenadas globales con origen arriba a la izquierda (igual que AppleScript y AX).
    let marco: CGRect
    let minimizada: Bool
    let seleccionada: Bool
    let z: Int
    var desde: Date = Date()
    /// Sesiones que viven en una ventana propia de ADA (no en Terminal.app).
    var propia: UUID? = nil
    var proyectoPropio: String? = nil

    var id: String { propia?.uuidString ?? tty }
    var corto: String { propia == nil ? tty.replacingOccurrences(of: "/dev/ttys", with: "s") : "ADA" }

    var esClaude: Bool { procesos.contains { $0 == "claude" || $0.hasSuffix("/claude") } }

    var estado: EstadoSesion {
        guard esClaude else { return .terminal }
        guard let c = tituloCrudo.unicodeScalars.first else { return .esperando }
        if c == "✳" { return .esperando }
        if CharacterSet.alphanumerics.contains(c) { return .esperando }
        return .trabajando
    }

    var titulo: String {
        var t = tituloCrudo
        if let c = t.unicodeScalars.first, !CharacterSet.alphanumerics.contains(c) {
            t = String(String.UnicodeScalarView(t.unicodeScalars.dropFirst()))
        }
        t = t.trimmingCharacters(in: .whitespaces)
        if t.isEmpty || t == "Terminal" || t == perfil {
            if esClaude { return "Claude Code" }
            let visibles = procesos.filter { !["login", "-zsh", "zsh", "-bash", "bash"].contains($0) }
            return visibles.last ?? "zsh"
        }
        return t
    }
}

struct Grupo: Identifiable {
    let proyecto: Proyecto?
    let sesiones: [Sesion]
    var id: String { proyecto?.id ?? "_sin" }
}

enum Modo: String, CaseIterable, Identifiable {
    case columnas, cuadricula, foco, proyectos
    var id: String { rawValue }

    var icono: String {
        switch self {
        case .columnas: return "rectangle.split.3x1"
        case .cuadricula: return "square.grid.2x2"
        case .foco: return "rectangle.leadinghalf.inset.filled"
        case .proyectos: return "rectangle.3.group"
        }
    }

    /// Atajo (⌘⇧ + letra dentro de ADA, ⌘⌥ desde otras apps) y su código de tecla.
    var atajo: String {
        switch self {
        case .columnas: return "⌘⇧C"
        case .cuadricula: return "⌘⇧G"
        case .foco: return "⌘⇧F"
        case .proyectos: return "⌘⇧Y"
        }
    }

    var nombre: String {
        switch self {
        case .columnas: return "Columnas"
        case .cuadricula: return "Cuadrícula"
        case .foco: return "Foco"
        case .proyectos: return "Proyecto"
        }
    }
}

// MARK: - Utilidades

extension Color {
    init(hex: String) {
        let (r, g, b) = rgb(hex)
        self.init(.sRGB, red: r, green: g, blue: b, opacity: 1)
    }
}

func rgb(_ hex: String) -> (Double, Double, Double) {
    var s = hex.trimmingCharacters(in: .whitespaces)
    if s.hasPrefix("#") { s.removeFirst() }
    guard s.count == 6, let v = UInt32(s, radix: 16) else { return (0.7, 0.7, 0.75) }
    return (Double((v >> 16) & 0xFF) / 255, Double((v >> 8) & 0xFF) / 255, Double(v & 0xFF) / 255)
}

/// Comillas simples para zsh.
func comillasShell(_ s: String) -> String {
    "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'"
}

/// Escapa una ruta como lo hace Terminal al soltar un archivo.
func escaparRuta(_ s: String) -> String {
    let especiales = Set(" !\"#$&'()*,;<=>?[\\]^`{|}~")
    var out = ""
    for c in s {
        if especiales.contains(c) { out.append("\\") }
        out.append(c)
    }
    return out
}

func plegar(_ s: String) -> String {
    s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es"))
}

/// Pasa un marco con origen arriba-izquierda a coordenadas de Cocoa.
func aCocoa(_ r: CGRect) -> CGRect {
    let alto = NSScreen.screens.first?.frame.height ?? 0
    return CGRect(x: r.minX, y: alto - r.maxY, width: r.width, height: r.height)
}

/// Pasa un marco de Cocoa a origen arriba-izquierda.
func aGlobal(_ r: CGRect) -> CGRect {
    let alto = NSScreen.screens.first?.frame.height ?? 0
    return CGRect(x: r.minX, y: alto - r.maxY, width: r.width, height: r.height)
}

let configuracionInicial = """
{
  "proyectos": [
    { "id": "nova", "nombre": "NOVA", "color": "#5AD8F2", "carpeta": "~/nova",
      "claves": ["nova"] },
    { "id": "ambar", "nombre": "ÁMBAR", "color": "#F5A524", "carpeta": "~/ambar",
      "claves": ["ambar"] },
    { "id": "bn", "nombre": "B&N", "color": "#9B7CF0", "carpeta": "~/bn",
      "claves": ["b&n", "bn"] },
    { "id": "personal", "nombre": "Personal", "color": "#B8BFCC", "carpeta": "~",
      "claves": ["terminal", "ada"] }
  ]
}
"""

/// Igual que @State. Las Command Line Tools no traen el plugin de macros de SwiftUI,
/// así que se envuelve State a mano (SwiftUI encuentra el State anidado por reflexión).
@propertyWrapper
struct Local<T>: DynamicProperty {
    private let caja: State<T>
    init(wrappedValue: T) { caja = State(initialValue: wrappedValue) }
    var wrappedValue: T {
        get { caja.wrappedValue }
        nonmutating set { caja.wrappedValue = newValue }
    }
    var projectedValue: Binding<T> { caja.projectedValue }
}
