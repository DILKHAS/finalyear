# Building TrustLens AI Android APK via GitHub Actions

Because your laptop does not have Java JDK / Android Studio installed locally, GitHub Actions will automatically compile `app-debug.apk` in the cloud in ~3 minutes.

## Steps to Get Your `.apk`

1. **Create a GitHub Repository** (e.g., `trustlens-ai`) at https://github.com/new
2. **Upload / Push `C:\Users\user\Desktop\final-year-project`** to the `main` branch:
   - Make sure `.github/workflows/build-apk.yml`, `frontend/`, and `backend/` are uploaded.
   - *(Do NOT upload `backend/.venv`, `frontend/node_modules`, or `backend/trustlens.db` — `.gitignore` skips them automatically if using Git/GitHub Desktop).*
3. **Open GitHub -> Actions Tab:**
   - Click **"Build TrustLens AI Android APK"** (or click **Run workflow**).
   - Once green, scroll down to **Artifacts** and download **`TrustLens-AI-APK`** (`app-debug.apk`).
4. **Install & Connect on Your Phone:**
   - Install `app-debug.apk` on your Android phone.
   - On the Login screen inside the APK, tap **"APK / Mobile Server URL Settings"**, enter your reachable FastAPI backend URL (e.g., a public Render/Cloudflare Tunnel URL or laptop LAN IP with Windows Firewall open on port 8000), and tap **Save & Test Connection**.
