// Makes the simulator's film small enough for a web page: 360 points wide, about 200 kilobits a second, like the Android films.
// Usage: film <in.mp4> <out.mp4>. Uses only what every Mac has, so no video program has to be installed.
import AVFoundation

let (from, to) = (URL(fileURLWithPath: CommandLine.arguments[1]), URL(fileURLWithPath: CommandLine.arguments[2]))
try? FileManager.default.removeItem(at: to)
let film = AVURLAsset(url: from)
guard let track = try await film.loadTracks(withMediaType: .video).first else { fatalError("no picture in the film") }
let size = try await track.load(.naturalSize)
let length = try await film.load(.duration)

let reader = try AVAssetReader(asset: film)
let frames = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange])
reader.add(frames)
let writer = try AVAssetWriter(outputURL: to, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: 360,
  AVVideoHeightKey: Int((360 * size.height / size.width / 2).rounded()) * 2,
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 200_000, AVVideoMaxKeyFrameIntervalDurationKey: 5, AVVideoProfileLevelKey: AVVideoProfileLevelH264MainAutoLevel],
])
input.expectsMediaDataInRealTime = false
writer.add(input)
guard reader.startReading(), writer.startWriting() else { fatalError("the film cannot be read or written") }
writer.startSession(atSourceTime: .zero)
var last = -1.0
while let frame = frames.copyNextSampleBuffer() {
  let at = CMSampleBufferGetPresentationTimeStamp(frame).seconds
  // Ten pictures a second are enough to follow a finger.
  if last >= 0, at - last < 0.095 { continue }
  last = at
  while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 2_000_000) }
  guard input.append(frame) else { fatalError("the film cannot be written: \(String(describing: writer.error))") }
}
input.markAsFinished()
// The simulator records a picture only when something changes, so the last one stays until the real end.
writer.endSession(atSourceTime: length)
await writer.finishWriting()
guard reader.status == .completed, writer.status == .completed else { fatalError("the film is not complete: \(String(describing: writer.error))") }
