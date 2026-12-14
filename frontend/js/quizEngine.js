import { requirePageAuth, initNavbar } from './auth.js';
import { apiRequest, showToast, escapeHtml, setLoading, refreshIcons } from './api.js';

await initNavbar({ active: 'explore' });
refreshIcons();
const user = await requirePageAuth();

const params = new URLSearchParams(window.location.search);
const conceptId = params.get('conceptId');
if (!conceptId) {
  window.location.href = 'explore.html';
}

let quizData = null;
let questions = [];
let currentIdx = 0;
let answers = {};
let timerInterval = null;
let secondsLeft = 0;
let startTime = Date.now();

async function loadQuiz() {
  try {
    const data = await apiRequest(`/quizzes/concept/${encodeURIComponent(conceptId)}`);
    quizData = data.quiz;
    questions = data.questions || [];

    document.getElementById('quiz-title').textContent = quizData.title;
    document.getElementById('quiz-instructions').textContent = quizData.instructions || '';
    document.getElementById('back-to-concept').href = `concept.html?slug=${encodeURIComponent(quizData.concept_slug)}`;
    document.getElementById('btn-return-concept').href = `concept.html?slug=${encodeURIComponent(quizData.concept_slug)}`;
    document.getElementById('quiz-meta').textContent = `Total Marks: ${quizData.total_marks} · Pass: ${quizData.passing_percentage}%`;

    renderAttempts(data.attempts || []);
    startQuiz();
  } catch (err) {
    showToast(err.message, 'error');
    document.getElementById('quiz-runner').innerHTML = `<div class="state-box state-box-error">${escapeHtml(err.message)}</div>`;
  }
}

function startQuiz() {
  answers = {};
  currentIdx = 0;
  startTime = Date.now();
  document.getElementById('quiz-runner').classList.remove('hidden');
  document.getElementById('quiz-results').classList.add('hidden');

  clearInterval(timerInterval);
  if (quizData.time_limit_minutes > 0) {
    secondsLeft = quizData.time_limit_minutes * 60;
    updateTimerDisplay();
    timerInterval = setInterval(() => {
      secondsLeft--;
      updateTimerDisplay();
      if (secondsLeft <= 0) {
        clearInterval(timerInterval);
        showToast('Time is up! Submitting quiz...', 'info');
        submitQuiz();
      }
    }, 1000);
  } else {
    document.getElementById('quiz-timer').textContent = 'Untimed';
  }

  renderQuestion();
}

function updateTimerDisplay() {
  const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const s = String(secondsLeft % 60).padStart(2, '0');
  document.getElementById('quiz-timer').textContent = `${m}:${s}`;
}

function renderNav() {
  const nav = document.getElementById('q-nav');
  nav.innerHTML = questions.map((q, idx) => {
    const isAnswered = answers[q.id] !== undefined && answers[q.id] !== '';
    return `<button type="button" class="q-nav-btn ${idx === currentIdx ? 'current' : ''} ${isAnswered ? 'answered' : ''}" data-idx="${idx}">${idx + 1}</button>`;
  }).join('');
  nav.querySelectorAll('.q-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentIdx = Number(btn.dataset.idx);
      renderQuestion();
    });
  });
}

function renderQuestion() {
  if (questions.length === 0) return;
  const q = questions[currentIdx];
  document.getElementById('q-counter').textContent = `Question ${currentIdx + 1} of ${questions.length} (${q.question_type.replace('_', ' ')})`;
  document.getElementById('q-marks').textContent = `${q.marks} marks`;
  document.getElementById('q-prompt').textContent = q.prompt;

  const area = document.getElementById('q-input-area');
  const saved = answers[q.id];

  if (q.question_type === 'mcq' || q.question_type === 'true_false') {
    const opts = Array.isArray(q.options) ? q.options : [];
    area.innerHTML = opts.map(opt => `
      <label class="option-label">
        <input type="radio" name="q_${q.id}" value="${escapeHtml(opt)}" ${saved === opt ? 'checked' : ''} />
        <span>${escapeHtml(opt)}</span>
      </label>
    `).join('');
    area.querySelectorAll('input[type="radio"]').forEach(inp => {
      inp.addEventListener('change', () => {
        answers[q.id] = inp.value;
        renderNav();
      });
    });
  } else if (q.question_type === 'fill_blank') {
    area.innerHTML = `
      <input id="fill-input" type="text" class="form-control" placeholder="Type your answer..." value="${escapeHtml(saved || '')}" />
    `;
    document.getElementById('fill-input').addEventListener('input', (e) => {
      answers[q.id] = e.target.value;
      renderNav();
    });
  } else if (q.question_type === 'short_answer') {
    area.innerHTML = `
      <textarea id="short-input" class="form-control" placeholder="Write a concise explanation...">${escapeHtml(saved || '')}</textarea>
    `;
    document.getElementById('short-input').addEventListener('input', (e) => {
      answers[q.id] = e.target.value;
      renderNav();
    });
  } else if (q.question_type === 'matching') {
    const left = q.options?.left || [];
    const right = q.options?.right || [];
    const currentMap = (saved && typeof saved === 'object') ? saved : {};
    area.innerHTML = left.map((item) => `
      <div class="match-row">
        <strong>${escapeHtml(item)}</strong>
        <select class="form-control match-select" data-left="${escapeHtml(item)}">
          <option value="">-- Select match --</option>
          ${right.map(r => `<option value="${escapeHtml(r)}" ${currentMap[item] === r ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
        </select>
      </div>
    `).join('');
    area.querySelectorAll('.match-select').forEach(sel => {
      sel.addEventListener('change', () => {
        if (!answers[q.id] || typeof answers[q.id] !== 'object') answers[q.id] = {};
        answers[q.id][sel.dataset.left] = sel.value;
        renderNav();
      });
    });
  }

  document.getElementById('btn-prev-q').disabled = currentIdx === 0;
  document.getElementById('btn-next-q').disabled = currentIdx === questions.length - 1;
  renderNav();
}

document.getElementById('btn-prev-q').addEventListener('click', () => {
  if (currentIdx > 0) { currentIdx--; renderQuestion(); }
});

document.getElementById('btn-next-q').addEventListener('click', () => {
  if (currentIdx < questions.length - 1) { currentIdx++; renderQuestion(); }
});

async function submitQuiz() {
  const btn = document.getElementById('btn-submit-quiz');
  setLoading(btn, true, 'Grading...');
  clearInterval(timerInterval);

  const timeTaken = Math.floor((Date.now() - startTime) / 1000);
  try {
    const res = await apiRequest(`/quizzes/${quizData.id}/attempt`, {
      method: 'POST',
      body: { answers, time_taken_seconds: timeTaken }
    });

    showToast(res.message, res.passed ? 'success' : 'info');
    if (res.newBadges?.length > 0) {
      res.newBadges.forEach(b => showToast(`Badge Earned: ${b.title}!`, 'success'));
    }

    renderResults(res);
    const histRes = await apiRequest(`/quizzes/${quizData.id}/history`);
    renderAttempts(histRes.attempts || []);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setLoading(btn, false);
  }
}

document.getElementById('btn-submit-quiz').addEventListener('click', submitQuiz);
document.getElementById('btn-retake').addEventListener('click', startQuiz);

function renderResults(res) {
  document.getElementById('quiz-runner').classList.add('hidden');
  document.getElementById('quiz-results').classList.remove('hidden');

  const heading = document.getElementById('res-heading');
  heading.textContent = res.passed ? 'Passed — Great Job' : 'Not Passed Yet — Keep Practicing';
  heading.className = res.passed ? 'text-success' : 'text-warning';

  document.getElementById('res-summary').textContent =
    `Score: ${res.score_obtained} / ${res.total_marks} (${res.percentage}%) · Passing: ${quizData.passing_percentage}%`;

  document.getElementById('res-breakdown').innerHTML = (res.breakdown || []).map((b, i) => `
    <div class="card result-card ${b.is_correct ? 'result-card-correct' : 'result-card-incorrect'}">
      <div class="flex-between mb-1">
        <strong>Q${i + 1}: ${escapeHtml(b.prompt)}</strong>
        <span class="badge ${b.is_correct ? 'badge-success' : 'badge-danger'}">${b.earned_marks} / ${b.marks}</span>
      </div>
      <p class="text-sm">Your answer: <code>${escapeHtml(typeof b.student_answer === 'object' ? JSON.stringify(b.student_answer) : (b.student_answer ?? 'No answer'))}</code></p>
      <p class="text-sm">Expected: <code>${escapeHtml(typeof b.correct_answer === 'object' ? JSON.stringify(b.correct_answer) : b.correct_answer)}</code></p>
      ${b.explanation ? `<p class="text-muted text-sm mt-1"><strong>Explanation:</strong> ${escapeHtml(b.explanation)}</p>` : ''}
    </div>
  `).join('');
  refreshIcons();
}

function renderAttempts(attempts) {
  const el = document.getElementById('attempt-history');
  if (attempts.length === 0) {
    el.innerHTML = '<div class="state-box text-sm">No attempts yet.</div>';
    return;
  }
  el.innerHTML = `
    <table>
      <thead><tr><th>Attempt</th><th>Score</th><th>Percentage</th><th>Result</th><th>Date</th></tr></thead>
      <tbody>
        ${attempts.map(a => `
          <tr>
            <td>Attempt ${a.attempt_number}</td>
            <td>${a.score_obtained} / ${a.total_marks}</td>
            <td>${a.percentage}%</td>
            <td><span class="badge ${a.passed ? 'badge-success' : 'badge-danger'}">${a.passed ? 'Passed' : 'Failed'}</span></td>
            <td>${new Date(a.submitted_at).toLocaleString()}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

if (user) loadQuiz();
