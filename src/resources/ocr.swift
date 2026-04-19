#!/usr/bin/env swift
import AppKit
import Foundation
import Vision

let args = CommandLine.arguments
guard args.count >= 2 else {
    FileHandle.standardError.write(
        "usage: ocr.swift <image_path> [language ...]\n".data(using: .utf8)!)
    exit(2)
}

let path = args[1]
let languages = args.count > 2 ? Array(args[2...]) : ["zh-Hans", "en-US"]

guard FileManager.default.fileExists(atPath: path) else {
    FileHandle.standardError.write("file not found: \(path)\n".data(using: .utf8)!)
    exit(1)
}

guard let image = NSImage(contentsOfFile: path) else {
    FileHandle.standardError.write("failed to load image: \(path)\n".data(using: .utf8)!)
    exit(1)
}

var rect = CGRect(x: 0, y: 0, width: image.size.width, height: image.size.height)
guard let cgImage = image.cgImage(forProposedRect: &rect, context: nil, hints: nil) else {
    FileHandle.standardError.write("failed to convert to CGImage\n".data(using: .utf8)!)
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = languages
request.usesLanguageCorrection = true

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])

do {
    try handler.perform([request])
    let observations = (request.results ?? []) as [VNRecognizedTextObservation]
    for obs in observations {
        if let candidate = obs.topCandidates(1).first {
            print(candidate.string)
        }
    }
} catch {
    FileHandle.standardError.write("OCR failed: \(error)\n".data(using: .utf8)!)
    exit(1)
}
