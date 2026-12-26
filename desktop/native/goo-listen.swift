// goo-listen: Goo's ears on a Mac. Listens to the microphone and turns speech into text with Apple's Speech framework,
// on the device when the Mac supports it (Apple Silicon and recent Intel Macs do for English), so audio isn't sent anywhere.
// Writes one JSON object per line to stdout:
//   {"t":"ready"}  {"t":"level","v":0.42}  {"t":"partial","text":"open my"}  {"t":"final","text":"open my notes"}
//   {"t":"error","code":"mic-denied"|"speech-denied"|"unavailable"|"no-input"}
// Stops on its own after 1.4 s of quiet once you've started talking, after 30 s, or when it reads "stop" on stdin.
// Built in CI as a universal binary (see .github/workflows/release.yml); the app runs it from Resources.
import AVFoundation
import Foundation
import Speech

setvbuf(stdout, nil, _IOLBF, 0)
func emit(_ o: [String: Any]) {
  if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) {
    print(s)
    fflush(stdout)
  }
}
func quit(_ code: Int32) -> Never {
  emit(["t": "end"])
  exit(code)
}

let args = CommandLine.arguments
let locale = Locale(identifier: args.count > 1 ? args[1] : (Locale.preferredLanguages.first ?? "en-US"))
let silence: TimeInterval = 1.4
let maxTime: TimeInterval = 30

final class Ears {
  let engine = AVAudioEngine()
  let recognizer: SFSpeechRecognizer?
  var request: SFSpeechAudioBufferRecognitionRequest?
  var task: SFSpeechRecognitionTask?
  var lastText = ""
  var lastChange = Date()
  var heardSomething = false
  var finished = false

  init() { recognizer = SFSpeechRecognizer(locale: locale) ?? SFSpeechRecognizer() }

  func start() {
    guard let rec = recognizer, rec.isAvailable else { emit(["t": "error", "code": "unavailable"]); quit(2) }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    if rec.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
    if #available(macOS 13, *) { req.addsPunctuation = true }
    request = req

    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    if format.channelCount == 0 { emit(["t": "error", "code": "no-input"]); quit(3) }
    var tick = 0
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buf, _ in
      self?.request?.append(buf)
      tick += 1
      if tick % 4 == 0, let ch = buf.floatChannelData?[0] {
        let n = Int(buf.frameLength)
        var sum: Float = 0
        for i in 0..<n { sum += ch[i] * ch[i] }
        let rms = sqrt(sum / Float(max(n, 1)))
        emit(["t": "level", "v": min(1, Double(rms) * 12)])
      }
    }
    engine.prepare()
    do { try engine.start() } catch { emit(["t": "error", "code": "no-input"]); quit(3) }

    task = rec.recognitionTask(with: req) { [weak self] result, err in
      guard let self = self else { return }
      if let r = result {
        let text = r.bestTranscription.formattedString
        if text != self.lastText {
          self.lastText = text
          self.lastChange = Date()
          self.heardSomething = !text.isEmpty
          emit(["t": "partial", "text": text])
        }
        if r.isFinal { self.finish() }
      } else if err != nil {
        self.finish()
      }
    }
    emit(["t": "ready"])

    let began = Date()
    Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in
      guard let self = self else { return }
      let quiet = Date().timeIntervalSince(self.lastChange)
      if (self.heardSomething && quiet > silence) || Date().timeIntervalSince(began) > maxTime || (!self.heardSomething && quiet > 8) {
        self.finish()
      }
    }
    // "stop" on stdin = the user let go of the key / Goo
    DispatchQueue.global().async {
      while let line = readLine() {
        if line.trimmingCharacters(in: .whitespaces) == "stop" { DispatchQueue.main.async { self.finish() } }
      }
      DispatchQueue.main.async { self.finish() }
    }
  }

  func finish() {
    if finished { return }
    finished = true
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    request?.endAudio()
    task?.cancel()
    emit(["t": "final", "text": lastText])
    quit(0)
  }
}

let ears = Ears()
func begin() {
  SFSpeechRecognizer.requestAuthorization { status in
    DispatchQueue.main.async {
      guard status == .authorized else { emit(["t": "error", "code": "speech-denied"]); quit(4) }
      switch AVCaptureDevice.authorizationStatus(for: .audio) {
      case .authorized: ears.start()
      case .notDetermined:
        AVCaptureDevice.requestAccess(for: .audio) { ok in
          DispatchQueue.main.async {
            if ok { ears.start() } else { emit(["t": "error", "code": "mic-denied"]); quit(5) }
          }
        }
      default: emit(["t": "error", "code": "mic-denied"]); quit(5)
      }
    }
  }
}
begin()
RunLoop.main.run()
