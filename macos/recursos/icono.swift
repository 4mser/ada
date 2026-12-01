import AppKit
let S: CGFloat = 1024
let img = NSImage(size: NSSize(width: S, height: S))
img.lockFocus()
let ctx = NSGraphicsContext.current!.cgContext
let cuerpo = CGRect(x: 100, y: 100, width: 824, height: 824)
let forma = CGPath(roundedRect: cuerpo, cornerWidth: 186, cornerHeight: 186, transform: nil)
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -14), blur: 34, color: NSColor.black.withAlphaComponent(0.45).cgColor)
ctx.addPath(forma); ctx.setFillColor(NSColor.black.cgColor); ctx.fillPath()
ctx.restoreGState()
ctx.saveGState(); ctx.addPath(forma); ctx.clip()
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let g = CGGradient(colorsSpace: cs, colors: [NSColor(srgbRed: 0.16, green: 0.17, blue: 0.22, alpha: 1).cgColor, NSColor(srgbRed: 0.035, green: 0.04, blue: 0.055, alpha: 1).cgColor] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: 924), end: CGPoint(x: 0, y: 100), options: [])
// luces difusas
func luz(_ c: NSColor, _ p: CGPoint, _ r: CGFloat) {
  let rg = CGGradient(colorsSpace: cs, colors: [c.withAlphaComponent(0.55).cgColor, c.withAlphaComponent(0).cgColor] as CFArray, locations: [0, 1])!
  ctx.drawRadialGradient(rg, startCenter: p, startRadius: 0, endCenter: p, endRadius: r, options: [])
}
luz(NSColor(srgbRed: 0.35, green: 0.85, blue: 0.95, alpha: 1), CGPoint(x: 300, y: 760), 420)
luz(NSColor(srgbRed: 0.61, green: 0.49, blue: 0.94, alpha: 1), CGPoint(x: 760, y: 300), 440)
// tres paneles de vidrio
let colores = [NSColor(srgbRed: 0.96, green: 0.65, blue: 0.14, alpha: 1), NSColor(srgbRed: 0.61, green: 0.49, blue: 0.94, alpha: 1), NSColor(srgbRed: 0.35, green: 0.85, blue: 0.95, alpha: 1)]
for (i, c) in colores.enumerated() {
  let d = CGFloat(i) * 70
  let r = CGRect(x: 230 + d, y: 470 - d, width: 430, height: 300)
  let p = CGPath(roundedRect: r, cornerWidth: 46, cornerHeight: 46, transform: nil)
  ctx.saveGState()
  ctx.setShadow(offset: CGSize(width: 0, height: -10), blur: 30, color: NSColor.black.withAlphaComponent(0.5).cgColor)
  ctx.addPath(p); ctx.setFillColor(NSColor(srgbRed: 0.07, green: 0.08, blue: 0.11, alpha: 0.82).cgColor); ctx.fillPath()
  ctx.restoreGState()
  ctx.addPath(p); ctx.setFillColor(c.withAlphaComponent(0.16).cgColor); ctx.fillPath()
  ctx.addPath(p); ctx.setStrokeColor(c.withAlphaComponent(0.9).cgColor); ctx.setLineWidth(5); ctx.strokePath()
  // barra de título
  let barra = CGPath(roundedRect: CGRect(x: r.minX + 36, y: r.maxY - 62, width: 110, height: 22), cornerWidth: 11, cornerHeight: 11, transform: nil)
  ctx.addPath(barra); ctx.setFillColor(c.cgColor); ctx.fillPath()
}
// prompt en el panel delantero
let a: [NSAttributedString.Key: Any] = [.font: NSFont.monospacedSystemFont(ofSize: 110, weight: .semibold), .foregroundColor: NSColor.white]
NSAttributedString(string: ">_", attributes: a).draw(at: CGPoint(x: 420, y: 375))
// brillo superior
ctx.addPath(forma); ctx.setStrokeColor(NSColor.white.withAlphaComponent(0.14).cgColor); ctx.setLineWidth(4); ctx.strokePath()
ctx.restoreGState()
img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "icono-1024.png"))
