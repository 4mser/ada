// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "ADA",
    platforms: [.macOS("26.0")],
    dependencies: [
        .package(url: "https://github.com/migueldeicaza/SwiftTerm", exact: "1.99.4"),
    ],
    targets: [
        .executableTarget(name: "ADA", dependencies: ["SwiftTerm"], path: "Fuentes"),
    ]
)
