# Spatial Pulse AR

## Use the AR features

1. Host the files in this folder on an HTTPS site. WebXR does not run when the page is opened as a local file.
2. Open the HTTPS page in Chrome on an ARCore-compatible Android phone.
3. Select AR Tape, Air Draw, or Stardust Trail in the feature tabs, then press **Start**.
4. Allow camera access when Chrome asks. The browser starts an immersive AR session and shows touch controls over the camera view.

AR Tape uses the center reticle to hit-test real surfaces. Place two points to read their tracked distance in metres and centimetres. Air Draw records the phone's tracked pose while **Hold to draw** is pressed, producing a spatial stroke. Stardust Trail records tracked phone movement in the horizontal plane, draws the route, and reports its length; it does not claim to count steps.

## Frame rate

The renderer is configured for a low-overhead XR frame loop. It requests 60 Hz only if the browser exposes `supportedFrameRates` and accepts `updateTargetFrameRate(60)`. Otherwise, Chrome and the device compositor choose the rate. The in-session HUD reports measured frame-loop FPS and the runtime rate when available. A web page cannot force hardware to sustain 60 FPS; camera, tracking, browser, display refresh, thermals, and GPU load set the practical ceiling.

## Runtime notes

- The page loads Three.js 0.180.0 from jsDelivr and Space Grotesk / Inter / DM Mono from Google Fonts.
- The AR session requires immersive AR, hit testing, and a DOM overlay for touch controls.
- The implementation intentionally reports unsupported devices and permission failures instead of replacing AR with a simulated camera scene.
- Performance must be measured on the target Android phone. This workspace does not include an ARCore device, so device tracking and sustained FPS have not been hardware-validated here.
