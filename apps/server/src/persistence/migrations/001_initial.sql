CREATE TABLE Activity (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('Preparing', 'Running', 'Settled')),
  createdAt TEXT NOT NULL,
  startedAt TEXT,
  settledAt TEXT
);

CREATE TABLE Student (
  studentId TEXT NOT NULL,
  groupName TEXT NOT NULL,
  activityId TEXT NOT NULL REFERENCES Activity(id) ON DELETE CASCADE,
  PRIMARY KEY (activityId, studentId)
);

CREATE TABLE Question (
  id TEXT PRIMARY KEY,
  activityId TEXT NOT NULL REFERENCES Activity(id) ON DELETE CASCADE,
  questionNumber INTEGER NOT NULL,
  prompt TEXT,
  "order" INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('Closed', 'Open')) DEFAULT 'Closed',
  stateChangedAt TEXT,
  UNIQUE (activityId, questionNumber)
);

CREATE TABLE AnswerLocation (
  id TEXT PRIMARY KEY,
  questionId TEXT NOT NULL REFERENCES Question(id) ON DELETE CASCADE,
  questionNumber INTEGER NOT NULL,
  subIndex INTEGER,
  sheetName TEXT NOT NULL,
  row INTEGER NOT NULL CHECK (row > 0),
  column INTEGER NOT NULL CHECK (column > 0),
  isMerged INTEGER NOT NULL CHECK (isMerged IN (0, 1)),
  placeholderText TEXT
);

CREATE TABLE Submission (
  id TEXT PRIMARY KEY,
  activityId TEXT NOT NULL REFERENCES Activity(id) ON DELETE CASCADE,
  questionNumber INTEGER NOT NULL,
  studentId TEXT NOT NULL,
  groupName TEXT NOT NULL,
  answerText TEXT NOT NULL,
  receivedAtNs TEXT NOT NULL,
  sequence INTEGER NOT NULL UNIQUE,
  judgedAtNs TEXT NOT NULL,
  acceptedState TEXT NOT NULL CHECK (
    acceptedState IN ('Queued', 'Submitted', 'Closed', 'Invalid')
  ),
  invalidReason TEXT,
  provisionalWinner INTEGER NOT NULL DEFAULT 0 CHECK (provisionalWinner IN (0, 1)),
  confirmedWinner INTEGER NOT NULL DEFAULT 0 CHECK (confirmedWinner IN (0, 1)),
  UNIQUE (activityId, studentId, questionNumber)
);

CREATE TABLE SubmissionQueue (
  sequence INTEGER PRIMARY KEY,
  submissionId TEXT NOT NULL UNIQUE REFERENCES Submission(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Processing', 'Done')),
  acceptedAt TEXT NOT NULL
);

CREATE TABLE WriteBackJob (
  id TEXT PRIMARY KEY,
  activityId TEXT NOT NULL REFERENCES Activity(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (
    status IN ('Queued', 'Writing', 'Completed', 'Failed')
  ),
  startedAt TEXT,
  completedAt TEXT,
  lastError TEXT,
  attemptCount INTEGER NOT NULL DEFAULT 0 CHECK (attemptCount BETWEEN 0 AND 3),
  nextAttemptAt TEXT
);

CREATE VIEW ReconnectState AS
SELECT
  Student.studentId AS studentId,
  Student.groupName AS groupName,
  Activity.stage AS activityStage,
  COALESCE((
    SELECT json_group_array(json_object(
      'questionNumber', Question.questionNumber,
      'state', Question.state
    ))
    FROM Question
    WHERE Question.activityId = Activity.id
  ), '[]') AS questionStates,
  COALESCE((
    SELECT json_group_array(json_object(
      'questionNumber', Submission.questionNumber,
      'answerText', Submission.answerText,
      'acceptedState', Submission.acceptedState,
      'invalidReason', Submission.invalidReason,
      'confirmedWinner', Submission.confirmedWinner
    ))
    FROM Submission
    WHERE Submission.activityId = Activity.id
      AND Submission.studentId = Student.studentId
  ), '[]') AS ownSubmissions
FROM Student
JOIN Activity ON Activity.id = Student.activityId;
