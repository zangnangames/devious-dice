import AVFoundation
import UIKit
import MediaPlayer

enum HardwareVolumeDirection {
    case initial
    case increased
    case decreased
    case unchanged
}

final class VolumeBridge: NSObject {
    private let audioSession = AVAudioSession.sharedInstance()
    private let onVolumeChange: (Float, HardwareVolumeDirection) -> Void
    private let volumeView = MPVolumeView(frame: .zero)
    private var previousVolume: Float?

    init(onVolumeChange: @escaping (Float, HardwareVolumeDirection) -> Void) {
        self.onVolumeChange = onVolumeChange
        super.init()
    }

    func attach(to view: UIView) {
        guard volumeView.superview == nil else { return }
        volumeView.alpha = 0.001
        volumeView.isUserInteractionEnabled = false
        volumeView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(volumeView)
        NSLayoutConstraint.activate([
            volumeView.widthAnchor.constraint(equalToConstant: 1),
            volumeView.heightAnchor.constraint(equalToConstant: 1),
            volumeView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            volumeView.topAnchor.constraint(equalTo: view.topAnchor),
        ])
    }

    func start() {
        try? audioSession.setActive(true)
        audioSession.addObserver(self, forKeyPath: #keyPath(AVAudioSession.outputVolume), options: [.initial, .new], context: nil)
    }

    deinit {
        audioSession.removeObserver(self, forKeyPath: #keyPath(AVAudioSession.outputVolume))
    }

    override func observeValue(
        forKeyPath keyPath: String?,
        of object: Any?,
        change: [NSKeyValueChangeKey : Any]?,
        context: UnsafeMutableRawPointer?
    ) {
        guard keyPath == #keyPath(AVAudioSession.outputVolume) else { return }
        let currentVolume = audioSession.outputVolume
        let direction: HardwareVolumeDirection

        if let previousVolume {
            if currentVolume > previousVolume {
                direction = .increased
            } else if currentVolume < previousVolume {
                direction = .decreased
            } else {
                direction = .unchanged
            }
        } else {
            direction = .initial
        }

        previousVolume = currentVolume
        onVolumeChange(currentVolume, direction)
    }
}
