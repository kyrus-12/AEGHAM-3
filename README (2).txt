FORCE, MOTION AND ENERGY - LIFETIME PIN + TYPE-YOUR-OWN-NAME
==========================================================================
A small Node.js server on Render (Web Service). No packages to install.

HOW IT WORKS - TWO PINs PER STUDENT
  When you tap GIVE PIN, the student gets TWO PINs. You can read both in your Teacher Panel.
    ONLINE PIN  (6 digits)  used when the device has internet. Checked by the server.
    OFFLINE PIN (8 digits)  STATIC, used when there is NO internet. Checked by the device itself.
  1. LIFETIME PINs. Neither PIN changes by itself. If one leaks, tap TAKE BACK: BOTH PINs and EVERY old
     login stop working at once, and you can give new PINs.
  2. NO NAME LIST. Names are never shown. The student must type their FULL name exactly as you enrolled
     it. Typing part of a name ("mari") finds nothing. Two students with the same name are also asked
     for their section.
  3. THE PINs ARE SHOWN ONCE, TO ONE DEVICE. After you give them, only the first device that is waiting
     sees them on screen (both together). Another device sees "already shown". After the student's first
     online login they are never shown on any screen again. You can always read them in your Teacher Panel.
  4. Wrong ONLINE PINs: 5 wrong tries lock that student for 1 minute, then 5, 30 and 60 minutes. You see a
     warning in the Teacher Panel. Wrong OFFLINE PINs: the device makes the student wait the same way.

OFFLINE USE (no internet)
  - After a device opens the site ONCE while online, the lessons open with no internet (service worker).
  - A student who is already logged in on that device stays logged in offline.
  - A student on a device that is logged out (for example a shared school computer) taps
    STUDENT > "No internet? Log in with your OFFLINE PIN" > types full name + OFFLINE PIN. The device checks
    the PIN by itself (takes about 1 second) and the student is in, with their locks and extra questions.
  - Every time a device opens the site while online it saves a small "pack" of the class's offline
    logins automatically. The pack holds NO readable names, PINs or locks: it is locked, and only the right
    name + OFFLINE PIN opens an entry.
  - What needs internet: giving/taking PINs (Teacher Panel), the first ever visit of a device,
    and the ONLINE PIN login.
  - TAKE BACK and offline devices: a device that has been offline since before the Take back still accepts
    the OLD offline PIN until it is online once (then it learns about it and the old login is cancelled).
    So after a Take back, ask students to open the site once with internet.
  - The OFFLINE PIN is 8 digits because a device can check it without the server. Somebody who copies a
    pack could try to guess PINs on their own computer (slow, many hours of work per student). Treat it
    as a school-level lock, and use Take back if you ever suspect a leak.

FILES (keep this folder layout in your GitHub repository):
  server.js            the server
  package.json         tells Render how to start it
  class-config.js      YOUR CLASS: students, locks, extra questions   <- the file you edit
  render.yaml          optional shortcut (Blueprint)
  public/index.html    the lessons + login + Teacher Panel
  public/sw.js, manifest.json, icon-192.png, icon-512.png   (these make the lessons work offline)
  README.txt           this guide
(students cannot download server.js, class-config.js or package.json - only public/ is shared)

STEP 1 - GITHUB (the website files)
  Make a GitHub repository (Private is fine) and upload everything in this folder, keeping public/ as a folder.

STEP 2 - RENDER: CREATE A WEB SERVICE  (not a Static Site)
  Render Dashboard > New + > Web Service > pick your repository, then:
    Runtime Node | Build Command: npm install | Start Command: npm start | Instance Type: Free
    Region: Singapore
  Environment Variables:
    TEACHER_PASSWORD = the teacher password you want (long and secret)
    PIN_SECRET       = any long random text (40+ letters and numbers).
                       NEVER CHANGE IT LATER - every student's PIN would change.
  (Step 3 adds two more variables.)  Create the service and wait for "Live".

STEP 3 - MAKE PINs PERMANENT  (needed on the Free plan, about 10 minutes, once)
  Why: a lifetime PIN, and especially TAKE BACK, must be remembered forever. Render's free plan forgets
  its files whenever the server sleeps or restarts, so the server saves its records in a second, PRIVATE
  GitHub repository instead.
  a) On GitHub make a NEW repository named  fme-data , set it to PRIVATE, and tick
     "Add a README file" (so it has a main branch). Do not put the website files in it.
  b) GitHub > your profile picture > Settings > Developer settings > Personal access tokens >
     Fine-grained tokens > Generate new token.
       Token name: fme-class   |  Expiration: the longest allowed (or No expiration)
       Repository access: "Only select repositories" > choose fme-data
       Permissions > Repository permissions > Contents: Read and write
     Generate token and COPY it (you only see it once).
  c) Render > your service > Environment > add:
       GITHUB_TOKEN = the token you copied
       GITHUB_REPO  = yourgithubname/fme-data
     Save. Render restarts the service.
  d) Open the Teacher Panel. The green bar must say "Connected. PINs are saved permanently."
  Notes: if the token expires, saving stops and the Teacher Panel shows a red warning - make a new token
         and replace GITHUB_TOKEN. The records hold no PINs and no passwords, only "given / taken back"
         counters. (Alternative: a paid Render plan with a Disk: set DATA_FILE=/var/data/state.json.)

STEP 4 - TRY IT
  Laptop: TEACHER > your password. Phone: STUDENT > type your full name > Continue > Request PIN.
  Teacher Panel: the student shows "Requested" > tap GIVE PIN > both PINs appear on the phone > type the ONLINE PIN.
  Next time the student types name + ONLINE PIN only (or name + OFFLINE PIN with no internet).

DAILY USE
  - Teacher Panel: GIVE PIN (one student), "Give PIN to everyone who requested", or the whole section
    (choose ONE section first - "All sections" is not allowed, so other sections stay closed).
  - The table shows the ONLINE PIN and the OFFLINE PIN of every student who was given PINs.
  - Status words: Requested / PIN given / In use (with last login).
  - TAKE BACK: use it when a PIN leaked, was lost, or a student should be locked out. It logs the student
    out on every device and cancels both PINs. The student then requests again and you give NEW PINs.
  - The yellow "wrong tries" number means someone keeps guessing that student's PIN.

CHANGING THE CLASS (class-config.js on GitHub, then Render redeploys by itself)
  - Enroll a student: add a line. Remove: delete the line (they can no longer log in).
  - Lock a student out of a lesson / topic (failed it): blockedLessons: [2, 3]  or  blockedTopics: ['1.3'].
  - Extra questions for selected students or one section only: EXTRA_QUESTIONS (examples inside the file).
  - Change the teacher password: Render > Environment > TEACHER_PASSWORD.

FREE PLAN: WHAT TO EXPECT
  - After 15 minutes without visitors the server sleeps; the next visit takes about a minute to wake up.
    Open the site a minute before class. Your PINs and take-backs are NOT lost (Step 3).
  - Lessons and the OFFLINE PIN work with no internet (see OFFLINE USE above).

SECURITY NOTES
  - The teacher password, PIN secret and class list stay on the server. Students never see a name list.
  - It is still a school-level lock: use a long TEACHER_PASSWORD, keep GITHUB_TOKEN private, and keep
    the fme-data repository private.
  - Worksheet download password is 1234 (search WS_PASS in public/index.html to change it).
