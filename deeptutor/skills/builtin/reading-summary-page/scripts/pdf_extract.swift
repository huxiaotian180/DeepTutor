import Foundation
import PDFKit

// Extract PDF text page by page with macOS PDFKit.
// Usage: swift pdf_extract.swift <file.pdf> [output.txt]

let args = CommandLine.arguments
guard args.count >= 2 else {
    FileHandle.standardError.write(Data("Usage: swift pdf_extract.swift <file.pdf> [output.txt]\n".utf8))
    exit(2)
}

let inputURL = URL(fileURLWithPath: args[1])
guard let document = PDFDocument(url: inputURL) else {
    FileHandle.standardError.write(Data("Cannot open PDF: \(args[1])\n".utf8))
    exit(1)
}

if document.isLocked {
    FileHandle.standardError.write(Data("PDF is encrypted and locked; unlock it first or provide plain text.\n".utf8))
    exit(1)
}

var output = ""
let title = (document.documentAttributes?[PDFDocumentAttribute.titleAttribute] as? String) ?? ""
output += "TITLE: \(title)\n"
output += "PAGES: \(document.pageCount)\n"

var emptyPages: [Int] = []

for index in 0..<document.pageCount {
    output += "\n\n===== PAGE \(index + 1) =====\n"
    guard let page = document.page(at: index), let raw = page.string, !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        emptyPages.append(index + 1)
        output += "[NO TEXT — likely a scanned page; use OCR or ask the user for the text]\n"
        continue
    }
    output += raw
    if !output.hasSuffix("\n") { output += "\n" }
}

if !emptyPages.isEmpty {
    FileHandle.standardError.write(Data("No extractable text on page(s): \(emptyPages.map(String.init).joined(separator: ", ")). These pages may be scanned images.\n".utf8))
}

if args.count >= 3 {
    do {
        try output.write(toFile: args[2], atomically: true, encoding: .utf8)
    } catch {
        FileHandle.standardError.write(Data("Cannot write \(args[2]): \(error.localizedDescription)\n".utf8))
        exit(1)
    }
} else {
    print(output)
}