// Writes play/qr/<name>.svg: codes that open each game (hearts), its page in another language
// (fa-hokm) and the homepage (home) on a phone, where assets/stores.js then offers the right app. Reads every code back before saving it. Run on a Mac from the repo root:
//     swift tools/build_qr.swift
import CoreImage
import Foundation

let root = "https://www.datgamesstudio.com/"
let context = CIContext()
var pages = ["home": ""]
for folder in ["play", "fa", "ar", "bn", "hi", "ne"] {
    for game in try FileManager.default.contentsOfDirectory(atPath: folder) where game != "qr" && FileManager.default.fileExists(atPath: "\(folder)/\(game)/index.html") {
        pages[folder == "play" ? game : "\(folder)-\(game)"] = "\(folder)/\(game)/"
    }
}
for (game, path) in pages.sorted(by: { $0.key < $1.key }) {
    let text = "\(root)\(path)?utm_source=qr"
    let filter = CIFilter(name: "CIQRCodeGenerator")!
    filter.setValue(text.data(using: .utf8)!, forKey: "inputMessage")
    filter.setValue("M", forKey: "inputCorrectionLevel")
    let image = filter.outputImage!
    let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: context, options: nil)!
    let big = image.transformed(by: CGAffineTransform(scaleX: 8, y: 8))
    let decoded = (detector.features(in: big).first as? CIQRCodeFeature)?.messageString
    guard decoded == text else { fatalError("\(game): read back \(decoded ?? "nothing")") }

    let size = Int(image.extent.width)
    var pixels = [UInt8](repeating: 0, count: size * size)
    context.render(image, toBitmap: &pixels, rowBytes: size, bounds: image.extent, format: .L8, colorSpace: CGColorSpaceCreateDeviceGray())
    var drawing = ""
    for y in 0..<size { for x in 0..<size where pixels[y * size + x] < 128 { drawing += "M\(x) \(y)h1v1h-1z" } }
    let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 \(size) \(size)\" shape-rendering=\"crispEdges\"><path fill=\"#fff\" d=\"M0 0h\(size)v\(size)H0z\"/><path d=\"\(drawing)\"/></svg>\n"
    try svg.write(toFile: "play/qr/\(game).svg", atomically: true, encoding: .utf8)
    print(game, size, text)
}
