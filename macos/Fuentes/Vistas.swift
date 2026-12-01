import AppKit
import SwiftUI
import UniformTypeIdentifiers

// MARK: - Vidrio

extension View {
    @ViewBuilder
    func vidrio(radio: CGFloat) -> some View {
        if #available(macOS 26.0, *) {
            self.glassEffect(.regular, in: .rect(cornerRadius: radio))
        } else {
            self.background(EfectoVisual().clipShape(RoundedRectangle(cornerRadius: radio, style: .continuous)))
        }
    }
}

struct EfectoVisual: NSViewRepresentable {
    func makeNSView(context: Context) -> NSVisualEffectView {
        let v = NSVisualEffectView()
        v.material = .hudWindow
        v.blendingMode = .behindWindow
        v.state = .active
        return v
    }
    func updateNSView(_ v: NSVisualEffectView, context: Context) {}
}

// MARK: - Panel

struct Raiz: View {
    @EnvironmentObject var e: Estado
    var body: some View {
        Group {
            if e.lado == .abajo { RaizHorizontal() } else { RaizVertical() }
        }
        .environment(\.colorScheme, .dark)
    }
}

/// Panel abajo: una barra ancha con las sesiones en fila.
struct RaizHorizontal: View {
    @EnvironmentObject var e: Estado

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 12) {
                Marca()
                BarraModos()
            }
            .frame(width: 300)
            Divider().opacity(0.4)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 18) {
                    if e.sesiones.isEmpty { Vacio().frame(width: 260).padding(.top, 20) }
                    ForEach(e.grupos) { g in SeccionVista(grupo: g, horizontal: true) }
                }
                .padding(.trailing, 8)
                .animation(.spring(response: 0.4, dampingFraction: 0.86), value: e.sesiones.map(\.id))
            }
            Divider().opacity(0.4)
            Pie().frame(width: 270)
        }
        .padding(16)
        .overlay(alignment: .top) {
            if let a = e.aviso {
                Text(a).font(.system(size: 11.5, weight: .medium)).lineLimit(1)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .vidrio(radio: 12).padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .vidrio(radio: 24)
    }
}

struct RaizVertical: View {
    @EnvironmentObject var e: Estado

    var body: some View {
        VStack(spacing: 0) {
            Encabezado()
                .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 12)

            if !e.permisoTerminal {
                Permiso(icono: "terminal", texto: "ADA necesita permiso para controlar Terminal.",
                        boton: "Abrir ajustes") {
                    NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation")!)
                }
                .padding(.horizontal, 12).padding(.bottom, 10)
            } else if !e.accesibilidad {
                Permiso(icono: "hand.point.up.left", texto: "Activa Accesibilidad para soltar archivos y ordenar con animación.",
                        boton: "Activar") { Ventanas.pedirAccesibilidad() }
                .padding(.horizontal, 12).padding(.bottom, 10)
            }

            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 18) {
                    if e.sesiones.isEmpty {
                        Vacio().padding(.top, 40)
                    }
                    ForEach(e.grupos) { g in
                        SeccionVista(grupo: g)
                            .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                }
                .padding(.horizontal, 12).padding(.bottom, 14)
                .animation(.spring(response: 0.4, dampingFraction: 0.86), value: e.sesiones.map(\.id))
            }

            Divider().opacity(0.4).padding(.horizontal, 16)
            Pie().padding(.horizontal, 14).padding(.vertical, 12)
        }
        .overlay(alignment: .bottom) {
            if let a = e.aviso {
                Text(a)
                    .font(.system(size: 11.5, weight: .medium))
                    .lineLimit(2).multilineTextAlignment(.center)
                    .padding(.horizontal, 14).padding(.vertical, 9)
                    .vidrio(radio: 14)
                    .padding(.horizontal, 16).padding(.bottom, 74)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .vidrio(radio: 26)
        .environment(\.colorScheme, .dark)
    }
}

struct Encabezado: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Marca()
            BarraModos()
        }
    }
}

struct Marca: View {
    @EnvironmentObject var e: Estado

    var body: some View {
            HStack(alignment: .center, spacing: 8) {
                Logo().frame(width: 26, height: 26)
                VStack(alignment: .leading, spacing: 1) {
                    Text("ADA").font(.system(size: 17, weight: .semibold, design: .rounded))
                    Text(e.resumen)
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                        .contentTransition(.numericText())
                }
                Spacer()
                BotonIcono(sistema: "keyboard", ayuda: "Atajos de teclado  (⌘⇧A)") { HojaAtajos.compartido.alternar() }
                BotonIcono(sistema: e.lado == .abajo ? "rectangle.leftthird.inset.filled" : "rectangle.bottomthird.inset.filled",
                           ayuda: e.lado == .abajo ? "Llevar el panel a la izquierda" : "Llevar el panel abajo") {
                    e.lado = e.lado == .abajo ? .izquierda : .abajo
                }
                if NSScreen.screens.count > 1 {
                    BotonIcono(sistema: "rectangle.on.rectangle.angled", ayuda: "Llevar el panel a la otra pantalla  (⌘⇧M)") {
                        e.otraPantalla?()
                    }
                }
                BotonIcono(sistema: e.escondido ? "pin" : "pin.slash",
                           ayuda: e.escondido ? "Fijar el panel  (⌘⇧P)" : "Esconder en el borde: sale al acercar el cursor  (⌘⇧P)") {
                    e.escondido.toggle()
                }
            }
    }
}

struct BarraModos: View {
    @EnvironmentObject var e: Estado
    @ObservedObject var foco = FocoProfundo.compartido

    var body: some View {
            HStack(spacing: 2) {
                ForEach(Modo.allCases) { m in
                    BotonModo(modo: m, activo: e.ultimoModo == m && !foco.activo) { e.ordenar(m) }
                }
                BotonModoVista(icono: "scope", nombre: "Profundo", activo: foco.activo,
                               ayuda: "Foco profundo  ⌘⇧D: la sesión al centro y el resto difuminado") { foco.alternar() }
            }
            .padding(3)
            .background(RoundedRectangle(cornerRadius: 11, style: .continuous).fill(.white.opacity(0.05)))
    }
}

struct Logo: View {
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .fill(LinearGradient(colors: [Color(white: 0.22), Color(white: 0.08)], startPoint: .top, endPoint: .bottom))
            VStack(spacing: 2.5) {
                Capsule().fill(Color(hex: "#5AD8F2")).frame(width: 14, height: 3)
                Capsule().fill(Color(hex: "#9B7CF0")).frame(width: 14, height: 3)
                Capsule().fill(Color(hex: "#F5A524")).frame(width: 14, height: 3)
            }
        }
        .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(.white.opacity(0.12), lineWidth: 0.5))
    }
}

struct BotonModo: View {
    let modo: Modo
    let activo: Bool
    let accion: () -> Void

    var body: some View {
        BotonModoVista(icono: modo.icono, nombre: modo.nombre, activo: activo,
                       ayuda: "\(modo.nombre)  \(modo.atajo)   ·   ⌘⇧O repite el último", accion: accion)
    }
}

struct BotonModoVista: View {
    let icono: String
    let nombre: String
    let activo: Bool
    let ayuda: String
    let accion: () -> Void
    @Local private var encima = false

    var body: some View {
        Button(action: accion) {
            VStack(spacing: 3) {
                Image(systemName: icono).font(.system(size: 13, weight: .medium))
                Text(nombre).font(.system(size: 9.5, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 6)
            .foregroundStyle(activo ? .primary : .secondary)
            .background(RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(.white.opacity(activo ? 0.12 : (encima ? 0.07 : 0))))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { encima = $0 }
        .help(ayuda)
    }
}

struct BotonIcono: View {
    let sistema: String
    var ayuda: String = ""
    var tamano: CGFloat = 12
    let accion: () -> Void
    @Local private var encima = false

    var body: some View {
        Button(action: accion) {
            Image(systemName: sistema)
                .font(.system(size: tamano, weight: .medium))
                .frame(width: 24, height: 24)
                .foregroundStyle(encima ? .primary : .secondary)
                .background(Circle().fill(.white.opacity(encima ? 0.1 : 0)))
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .onHover { encima = $0 }
        .help(ayuda)
    }
}

struct Permiso: View {
    let icono: String
    let texto: String
    let boton: String
    let accion: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: icono).font(.system(size: 13)).foregroundStyle(.secondary)
            Text(texto).font(.system(size: 11)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            Button(boton, action: accion).controlSize(.small)
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(.white.opacity(0.06)))
    }
}

struct Vacio: View {
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "terminal").font(.system(size: 26, weight: .light)).foregroundStyle(.tertiary)
            Text("No hay sesiones abiertas").font(.system(size: 12, weight: .medium)).foregroundStyle(.secondary)
            Text("Abre una desde abajo, por proyecto.").font(.system(size: 11)).foregroundStyle(.tertiary)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - Secciones y tarjetas

struct SeccionVista: View {
    @EnvironmentObject var e: Estado
    let grupo: Grupo
    var horizontal = false

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 7) {
                Circle().fill(grupo.proyecto?.tinte ?? Color(white: 0.45)).frame(width: 7, height: 7)
                Text((grupo.proyecto?.nombre ?? "Sin proyecto").uppercased())
                    .font(.system(size: 10.5, weight: .semibold)).tracking(0.9)
                    .foregroundStyle(.secondary)
                Text("\(grupo.sesiones.count)")
                    .font(.system(size: 10.5, weight: .medium).monospacedDigit())
                    .foregroundStyle(.tertiary)
                Spacer()
                if let p = grupo.proyecto {
                    BotonIcono(sistema: "macwindow.on.rectangle", ayuda: "Traer \(p.nombre) al frente y ordenar", tamano: 11) {
                        e.ordenar(e.ultimoModo, proyecto: p)
                    }
                    BotonIcono(sistema: "plus", ayuda: "Nueva sesión de \(p.nombre)", tamano: 11) { e.nueva(p) }
                }
            }
            .padding(.leading, 6)

            if horizontal {
                HStack(alignment: .top, spacing: 8) {
                    ForEach(grupo.sesiones) { s in Tarjeta(sesion: s, proyecto: grupo.proyecto).frame(width: 220) }
                }
            } else {
                ForEach(grupo.sesiones) { s in
                    Tarjeta(sesion: s, proyecto: grupo.proyecto)
                }
            }
        }
    }
}

struct Tarjeta: View {
    @EnvironmentObject var e: Estado
    let sesion: Sesion
    let proyecto: Proyecto?
    @Local private var encima = false
    @Local private var apuntada = false

    var tinte: Color { proyecto?.tinte ?? Color(white: 0.6) }
    var esFrente: Bool { e.alFrente?.tty == sesion.tty }

    var body: some View {
        HStack(spacing: 11) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(tinte.opacity(sesion.minimizada ? 0.35 : 1))
                .frame(width: 3)
                .padding(.vertical, 2)
            VStack(alignment: .leading, spacing: 5) {
                Text(sesion.titulo)
                    .font(.system(size: 12.5, weight: .medium))
                    .foregroundStyle(sesion.minimizada ? .secondary : .primary)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 6) {
                    PuntoEstado(estado: sesion.estado, tinte: tinte)
                    Text(sesion.estado.texto).font(.system(size: 10.5, weight: .medium))
                        .foregroundStyle(sesion.estado == .trabajando ? tinte : .secondary)
                    TimelineView(.periodic(from: .now, by: 20)) { ctx in
                        Text("· " + relativo(sesion.desde, ahora: ctx.date))
                            .font(.system(size: 10.5)).foregroundStyle(.tertiary)
                    }
                    Spacer(minLength: 0)
                    if sesion.minimizada {
                        Image(systemName: "minus.circle").font(.system(size: 10)).foregroundStyle(.tertiary)
                    }
                    if let n = e.numero(de: sesion), n <= 9 {
                        Text("⌘⇧\(n)")
                            .font(.system(size: 9.5, weight: .medium, design: .rounded))
                            .foregroundStyle(.tertiary)
                    }
                }
            }
        }
        .padding(.horizontal, 10).padding(.vertical, 9)
        .background(
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .fill(.white.opacity(apuntada ? 0.12 : (encima ? 0.085 : 0.045)))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(apuntada ? tinte : (esFrente ? tinte.opacity(0.55) : .white.opacity(0.06)),
                              style: StrokeStyle(lineWidth: apuntada ? 1.5 : 1, dash: apuntada ? [5, 4] : []))
        )
        .overlay(alignment: .center) {
            if apuntada {
                Label("Soltar aquí", systemImage: "arrow.down.doc")
                    .font(.system(size: 11, weight: .semibold))
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .vidrio(radio: 10)
            }
        }
        .contentShape(RoundedRectangle(cornerRadius: 13))
        .onHover { encima = $0 }
        .onTapGesture { e.enfocar(sesion) }
        .onDrop(of: [UTType.fileURL], isTargeted: $apuntada) { p in
            cargarURLs(p) { e.adjuntar($0, a: sesion) }
            return true
        }
        .animation(.easeOut(duration: 0.15), value: encima)
        .animation(.easeOut(duration: 0.15), value: apuntada)
        .contextMenu {
            Button("Ir a la ventana") { e.enfocar(sesion) }
            Menu("Proyecto") {
                ForEach(e.proyectos) { p in
                    Button {
                        e.asignar(sesion, p)
                    } label: {
                        if p.perfil == sesion.perfil { Label(p.nombre, systemImage: "checkmark") } else { Text(p.nombre) }
                    }
                }
                Divider()
                Button("Sin proyecto (color original)") { e.asignar(sesion, nil) }
            }
            if sesion.propia == nil && sesion.esClaude {
                Divider()
                Button("Continuar en una ventana de ADA…") { e.continuarEnADA(sesion) }
            }
            if let p = proyecto {
                Divider()
                Button("Nueva sesión de \(p.nombre)") { e.nueva(p) }
                Button("Mostrar carpeta en Finder") { e.mostrarCarpeta(p) }
            }
        }
        .help(sesion.tituloCrudo + "  ·  " + sesion.corto)
    }
}

struct PuntoEstado: View {
    let estado: EstadoSesion
    let tinte: Color
    @Local private var respira = false

    var body: some View {
        Group {
            switch estado {
            case .trabajando:
                Circle().fill(tinte)
                    .opacity(respira ? 1 : 0.35)
                    .onAppear {
                        withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { respira = true }
                    }
            case .esperando:
                Circle().strokeBorder(.white.opacity(0.85), lineWidth: 1.3)
            case .terminal:
                Circle().fill(.white.opacity(0.25))
            }
        }
        .frame(width: 6, height: 6)
    }
}

func relativo(_ d: Date, ahora: Date) -> String {
    let s = Int(ahora.timeIntervalSince(d))
    if s < 60 { return "ahora" }
    let m = s / 60
    if m < 60 { return "\(m) min" }
    let h = m / 60
    return "\(h) h \(m % 60) min"
}

// MARK: - Pie

struct Pie: View {
    @EnvironmentObject var e: Estado
    let columnas = [GridItem(.adaptive(minimum: 76), spacing: 6)]

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Text("NUEVA SESIÓN").font(.system(size: 10, weight: .semibold)).tracking(0.9).foregroundStyle(.tertiary)
                Spacer()
                Ajustes()
            }
            LazyVGrid(columns: columnas, alignment: .leading, spacing: 6) {
                ForEach(e.proyectos) { p in Ficha(proyecto: p) }
            }
        }
    }
}

struct Ficha: View {
    @EnvironmentObject var e: Estado
    let proyecto: Proyecto
    @Local private var encima = false

    var body: some View {
        Button { e.nueva(proyecto) } label: {
            HStack(spacing: 6) {
                Circle().fill(proyecto.tinte).frame(width: 6, height: 6)
                Text(proyecto.nombre).font(.system(size: 11, weight: .medium)).lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 9).padding(.vertical, 6)
            .background(RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(encima ? proyecto.tinte.opacity(0.18) : .white.opacity(0.05)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { encima = $0 }
        .animation(.easeOut(duration: 0.12), value: encima)
        .help("Abrir Claude en \(proyecto.carpeta)")
    }
}

struct Ajustes: View {
    @EnvironmentObject var e: Estado

    var body: some View {
        Menu {
            Toggle("Avisar cuando Claude termine", isOn: $e.notificar)
            Toggle("Zonas para soltar archivos sobre Terminal", isOn: $e.zonasArrastre)
            Toggle("Reordenar al abrir o cerrar ventanas", isOn: $e.autoOrden)
            Toggle("Abrir ADA al iniciar sesión", isOn: $e.alIniciar)
            Picker("Panel", selection: $e.lado) {
                Text("A la izquierda").tag(LadoPanel.izquierda)
                Text("Abajo").tag(LadoPanel.abajo)
            }
            Divider()
            Button("Atajos de teclado…   ⌘⇧A") { HojaAtajos.compartido.alternar() }
            Button(FocoProfundo.compartido.activo ? "Salir del foco profundo" : "Foco profundo   ⌘⇧D") { FocoProfundo.compartido.alternar() }
            Divider()
            Button("Editar proyectos…") { e.editarProyectos() }
            Button("Recargar proyectos") { e.recargar() }
            Button("Instalar colores en Terminal") { e.instalarColores() }
            if !e.accesibilidad { Button("Permiso de Accesibilidad…") { Ventanas.pedirAccesibilidad() } }
            Divider()
            Button("⌘⇧P esconder o fijar el panel · ⌘⇧N nueva sesión") {}.disabled(true)
            Button("⌘⇧1–9 ir a sesión · ⌘⇧O ordenar · ⌘T nueva aquí") {}.disabled(true)
            Button("⌘⇧C columnas · ⌘⇧G cuadrícula · ⌘⇧F foco · ⌘⇧Y por proyecto") {}.disabled(true)
            Divider()
            Button("Salir de ADA") { NSApp.terminate(nil) }
        } label: {
            Image(systemName: "slider.horizontal.3").font(.system(size: 12, weight: .medium))
        }
        .menuStyle(.borderlessButton)
        .menuIndicator(.hidden)
        .fixedSize()
    }
}

