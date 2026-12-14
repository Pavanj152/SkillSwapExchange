function normalizeText(val) {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function gradeQuizQuestions(questions, submittedAnswers = {}) {
  let scoreObtained = 0;
  let totalMarks = 0;
  const breakdown = [];

  for (const q of questions) {
    const marks = Number(q.marks) || 1;
    totalMarks += marks;

    const studentAnswer = submittedAnswers[q.id];
    const correct = q.correct_answer;
    let isCorrect = false;
    let earned = 0;
    let needsManualReview = false;

    if (q.question_type === 'mcq' || q.question_type === 'true_false') {
      isCorrect = normalizeText(studentAnswer) === normalizeText(correct);
      earned = isCorrect ? marks : 0;
    } else if (q.question_type === 'fill_blank') {
      const acceptedList = Array.isArray(correct) ? correct : [correct];
      isCorrect = acceptedList.some((ans) => normalizeText(ans) === normalizeText(studentAnswer));
      earned = isCorrect ? marks : 0;
    } else if (q.question_type === 'matching') {
      if (studentAnswer && typeof studentAnswer === 'object' && correct && typeof correct === 'object') {
        const keys = Object.keys(correct);
        if (keys.length > 0) {
          const matchedCount = keys.filter(
            (k) => normalizeText(studentAnswer[k]) === normalizeText(correct[k])
          ).length;
          isCorrect = matchedCount === keys.length;
          earned = Number(((matchedCount / keys.length) * marks).toFixed(2));
        }
      }
    } else if (q.question_type === 'short_answer') {
      const answerText = normalizeText(studentAnswer);
      const keywords = Array.isArray(correct?.keywords)
        ? correct.keywords
        : Array.isArray(correct)
          ? correct
          : [correct];

      if (answerText && keywords.length > 0) {
        const hitCount = keywords.filter((kw) => answerText.includes(normalizeText(kw))).length;
        if (hitCount > 0) {
          const ratio = Math.min(1, hitCount / Math.max(1, Math.ceil(keywords.length / 2)));
          earned = Number((ratio * marks).toFixed(2));
          isCorrect = ratio >= 0.5;
        }
      }
      needsManualReview = !isCorrect && answerText.length > 0;
    }

    scoreObtained += earned;
    breakdown.push({
      question_id: q.id,
      question_type: q.question_type,
      prompt: q.prompt,
      student_answer: studentAnswer ?? null,
      correct_answer: q.correct_answer,
      explanation: q.explanation,
      marks,
      earned_marks: earned,
      is_correct: isCorrect,
      needs_manual_review: needsManualReview
    });
  }

  const percentage = totalMarks > 0 ? Number(((scoreObtained / totalMarks) * 100).toFixed(2)) : 0;

  return {
    scoreObtained: Number(scoreObtained.toFixed(2)),
    totalMarks,
    percentage,
    breakdown
  };
}
