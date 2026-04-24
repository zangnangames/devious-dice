import CoreMotion
import Foundation

final class MotionBridge {
    private let motionManager = CMMotionManager()
    private let onShake: () -> Void
    private var lastMagnitude: Double = 0
    private var lastShakeAt: TimeInterval = 0

    private let threshold: Double = 1.18
    private let cooldown: TimeInterval = 1.1

    init(onShake: @escaping () -> Void) {
        self.onShake = onShake
    }

    func start() {
        guard motionManager.isAccelerometerAvailable else { return }
        motionManager.accelerometerUpdateInterval = 1.0 / 30.0
        motionManager.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
            guard let self, let acceleration = data?.acceleration else { return }

            let magnitude = sqrt(
                acceleration.x * acceleration.x +
                acceleration.y * acceleration.y +
                acceleration.z * acceleration.z
            )
            let delta = abs(magnitude - lastMagnitude)
            lastMagnitude = magnitude

            let now = Date().timeIntervalSince1970
            if delta > threshold, now - lastShakeAt > cooldown {
                lastShakeAt = now
                onShake()
            }
        }
    }

    func stop() {
        motionManager.stopAccelerometerUpdates()
    }
}
