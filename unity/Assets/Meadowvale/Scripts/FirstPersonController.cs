using UnityEngine;
using UnityEngine.UI;

namespace Meadowvale
{
    // First-person walking for phones (left-thumb joystick, right-thumb look) and keyboard/mouse in the editor.
    [RequireComponent(typeof(CharacterController))]
    public class FirstPersonController : MonoBehaviour
    {
        public Transform cameraPivot;
        public float walkSpeed = 3.6f, runSpeed = 6.5f, lookSensitivity = 0.12f, gravity = -18f;

        CharacterController cc;
        float yaw, pitch, vy, bobPhase;
        Vector3 vel;
        Vector3 camBase;

        // touch state
        int moveId = -1, lookId = -1;
        Vector2 moveOrigin, moveVec, lastLook;
        RectTransform joyBase, joyKnob;

        void Start()
        {
            cc = GetComponent<CharacterController>();
            yaw = transform.eulerAngles.y;
            if (cameraPivot) camBase = cameraPivot.localPosition;
            Application.targetFrameRate = 60;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            if (Application.isMobilePlatform) BuildTouchUI();
        }

        void BuildTouchUI()
        {
            var canvasGo = new GameObject("TouchUI", typeof(Canvas), typeof(CanvasScaler));
            var canvas = canvasGo.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = canvasGo.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.matchWidthOrHeight = 1;
            joyBase = MakeCircle(canvasGo.transform, 260, new Color(1, 0.97f, 0.9f, 0.18f));
            joyKnob = MakeCircle(joyBase, 110, new Color(1, 0.97f, 0.9f, 0.75f));
            joyBase.gameObject.SetActive(false);
        }

        static RectTransform MakeCircle(Transform parent, float size, Color c)
        {
            var go = new GameObject("Circle", typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.sprite = CircleSprite();
            img.color = c;
            img.raycastTarget = false;
            var rt = go.GetComponent<RectTransform>();
            rt.sizeDelta = new Vector2(size, size);
            rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(0.5f, 0.5f);
            return rt;
        }

        static Sprite circle;
        static Sprite CircleSprite()
        {
            if (circle) return circle;
            const int n = 128;
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, false);
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float d = Vector2.Distance(new Vector2(x, y), new Vector2(n / 2f, n / 2f)) / (n / 2f);
                    tex.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01((1 - d) * 24)));
                }
            tex.Apply();
            circle = Sprite.Create(tex, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f));
            return circle;
        }

        void HandleTouches()
        {
            float scale = 1920f / Mathf.Max(1, Screen.width);
            for (int i = 0; i < Input.touchCount; i++)
            {
                var t = Input.GetTouch(i);
                if (t.phase == TouchPhase.Began)
                {
                    if (t.position.x < Screen.width * 0.45f && moveId < 0)
                    {
                        moveId = t.fingerId; moveOrigin = t.position; moveVec = Vector2.zero;
                        if (joyBase)
                        {
                            joyBase.gameObject.SetActive(true);
                            joyBase.position = t.position;
                            joyKnob.anchoredPosition = Vector2.zero;
                        }
                    }
                    else if (lookId < 0) { lookId = t.fingerId; lastLook = t.position; }
                }
                else if (t.phase == TouchPhase.Moved || t.phase == TouchPhase.Stationary)
                {
                    if (t.fingerId == moveId)
                    {
                        Vector2 delta = (t.position - moveOrigin) * scale;
                        moveVec = Vector2.ClampMagnitude(delta / 120f, 1f);
                        if (joyKnob) joyKnob.anchoredPosition = moveVec * 120f;
                    }
                    else if (t.fingerId == lookId)
                    {
                        Vector2 d = (t.position - lastLook) * scale;
                        lastLook = t.position;
                        yaw += d.x * lookSensitivity;
                        pitch = Mathf.Clamp(pitch - d.y * lookSensitivity, -75, 75);
                    }
                }
                else if (t.phase == TouchPhase.Ended || t.phase == TouchPhase.Canceled)
                {
                    if (t.fingerId == moveId) { moveId = -1; moveVec = Vector2.zero; if (joyBase) joyBase.gameObject.SetActive(false); }
                    if (t.fingerId == lookId) lookId = -1;
                }
            }
        }

        void Update()
        {
            if (ShotDirector.Active) return;
            Vector2 input = Vector2.zero;
            bool run = false;
            if (Input.touchSupported && Input.touchCount > 0 || moveId >= 0 || lookId >= 0) HandleTouches();
            input += moveVec;
#if UNITY_EDITOR || UNITY_STANDALONE
            input += new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
            run = Input.GetKey(KeyCode.LeftShift);
            if (Input.GetMouseButton(1) || Cursor.lockState == CursorLockMode.Locked)
            {
                yaw += Input.GetAxis("Mouse X") * 2.2f;
                pitch = Mathf.Clamp(pitch - Input.GetAxis("Mouse Y") * 2.2f, -75, 75);
            }
#endif
            input = Vector2.ClampMagnitude(input, 1f);
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (cameraPivot) cameraPivot.localRotation = Quaternion.Euler(pitch, 0, 0);

            float speed = (run || input.magnitude > 0.95f && moveId >= 0 ? runSpeed * 0.85f : walkSpeed);
            Vector3 target = (transform.forward * input.y + transform.right * input.x) * speed;
            vel = Vector3.Lerp(vel, target, 1 - Mathf.Exp(-Time.deltaTime * 9));
            vy = cc.isGrounded ? -1f : vy + gravity * Time.deltaTime;
            cc.Move((vel + Vector3.up * vy) * Time.deltaTime);

            // gentle head bob
            float hs = new Vector2(vel.x, vel.z).magnitude;
            bobPhase += Time.deltaTime * hs * 1.9f;
            if (cameraPivot)
                cameraPivot.localPosition = camBase + new Vector3(0, Mathf.Sin(bobPhase * 2) * 0.035f * Mathf.Clamp01(hs / 3), 0);
        }
    }
}
