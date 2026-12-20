/* =====================================================================
   CLASS-CONFIG.JS  -  your class list (PRIVATE: students cannot download this file)
   ---------------------------------------------------------------------
   1. STUDENTS         - who is enrolled (add / delete lines)
   2. LOCKS            - stop a student from opening a lesson or topic
   3. EXTRA_QUESTIONS  - questions given ONLY to the students you pick

   The teacher password is NOT here. You set it in Render:
       Dashboard > your service > Environment > TEACHER_PASSWORD

   After editing: save, upload (commit) the file to GitHub. Render redeploys by itself.
   ===================================================================== */

module.exports = {

  /* Time zone used for the dates shown in the Teacher Panel. */
  TIMEZONE: 'Asia/Manila',

  /* ---------- 1. STUDENTS ----------
     name    : the FULL name the student must type to find themselves. Names are never
               listed on the student screen, so nobody can browse who is enrolled.
               Two students with the same name? Put them in different sections; the
               student is then also asked to type the section.
     section : the class section (the Teacher Panel groups by this)

     PINs are NOT written here. The teacher taps "Give PIN" in the Teacher Panel.
     The student gets TWO PINs for life: a 6-digit ONLINE PIN and an 8-digit OFFLINE
     PIN (for when there is no internet). They are shown on ONE device only, once. If one leaks, tap "Take back" in the Teacher Panel: both old PINs and
     every old login stop working, and new PINs can be given.

     To REMOVE a student from the class: delete their line.

     ---------- 2. LOCKS (cannot proceed) ----------
     Topic numbers are the ones shown in the lessons: 1.3 = Lesson 1, Section 3.
     blockedLessons : [2, 3]      locks all of Lesson 2 and Lesson 3
     blockedTopics  : ['1.3']     locks only Lesson 1 > Section 3
     Example: a student who failed Lesson 1 gets  blockedLessons: [2, 3]
     To let the student continue again, delete the lock and upload.        */
  STUDENTS: [
    { name: 'Juan Dela Cruz',  section: 'Grade 8 - Rizal' },
    { name: 'Maria Santos',    section: 'Grade 8 - Rizal',      blockedTopics: ['1.3'] },
    { name: 'Mario Reyes',     section: 'Grade 8 - Bonifacio',  blockedLessons: [2, 3] },
    { name: 'Maricel Garcia',  section: 'Grade 8 - Bonifacio' },
    { name: 'Ana Lopez',       section: 'Grade 8 - Rizal' },
    { name: 'Ana Lopez',       section: 'Grade 8 - Bonifacio' },
    { name: 'Pedro Ramos',     section: 'Grade 8 - Bonifacio' }
    // ^^^ These are SAMPLE students. Replace them with your real class list.
  ],

  /* ---------- 3. EXTRA QUESTIONS (only for selected students) ----------
     topic    : '1.2' = Lesson 1, Section 2
     students : ['Name One', 'Name Two']   (spelling must match STUDENTS)
     sections : ['Grade 8 - Rizal']        (everyone in that section)
                (use students, sections, or both. Nobody else sees the question.)
     type     : 'mc'  multiple choice  -> q, right, wrongs: [3 wrong answers]
                'id'  identification   -> q, a: ['answer', 'other accepted answer']
                'fib' fill in the blank-> q (use ____ for the blank), a: ['answer']
                'tf'  true or false    -> q, a: true or false, why: 'explanation'  */
  EXTRA_QUESTIONS: [
    { students: ['Maria Santos'], topic: '1.1', type: 'id',
      q: 'What do we call a push or a pull on an object?', a: ['force'] },

    { students: ['Maria Santos', 'Juan Dela Cruz'], topic: '2.2', type: 'mc',
      q: 'A car travels 100 m in 20 s. What is its speed?',
      right: '5 m/s', wrongs: ['2000 m/s', '0.2 m/s', '80 m/s'] },

    { sections: ['Grade 8 - Bonifacio'], topic: '1.2', type: 'tf',
      q: 'Friction always helps an object move faster.', a: false,
      why: 'Friction opposes motion, so it slows moving objects down.' }
    // ^^^ These are SAMPLES. Delete them or write your own.
  ]
};
