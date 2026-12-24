// Writes play/qr/<game>.svg: codes that open each game on a phone, where assets/stores.js then
// offers the right app. Reads every code back before saving it. Run on a Mac from the repo root:
//     swift tools/build_qr.swift
import CoreImage
import Foundation

let root = "https://www.datgamesstudio.com/play/"
let context = CIContext()
for game in try FileManager.default.contentsOfDirectory(atPath: "play").sorted() where game != "qr" && FileManager.default.fileExists(atPath: "play/\(game)/index.html") {
    let text = "\(root)\(game)/?utm_source=qr"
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
    var path = ""
    for y in 0..<size { for x in 0..<size where pixels[y * size + x] < 128 { path += "M\(x) \(y)h1v1h-1z" } }
    let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 \(size) \(size)\" shape-rendering=\"crispEdges\"><path fill=\"#fff\" d=\"M0 0h\(size)v\(size)H0z\"/><path d=\"\(path)\"/></svg>\n"
    try svg.write(toFile: "play/qr/\(game).svg", atomically: true, encoding: .utf8)
    print(game, size, text)
}
