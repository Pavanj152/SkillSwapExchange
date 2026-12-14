import PDFDocument from 'pdfkit';

export function generateCourseCertificatePdf({
  studentName,
  skillName,
  categoryName,
  verificationCode,
  issuedAt
}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 48
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width;
    const height = doc.page.height;

    // Background & Border
    doc.rect(0, 0, width, height).fill('#f8fafc');
    doc.lineWidth(6).strokeColor('#1e3a8a').rect(24, 24, width - 48, height - 48).stroke();
    doc.lineWidth(1.5).strokeColor('#0ea5e9').rect(34, 34, width - 68, height - 68).stroke();

    // Header
    doc.fillColor('#1e3a8a')
      .fontSize(14)
      .font('Helvetica-Bold')
      .text('SKILLSWAP — STUDENTS SKILL EXCHANGE PLATFORM', 0, 72, { align: 'center' });

    doc.fillColor('#0f172a')
      .fontSize(34)
      .font('Helvetica-Bold')
      .text('CERTIFICATE OF COMPLETION', 0, 108, { align: 'center' });

    doc.fillColor('#475569')
      .fontSize(14)
      .font('Helvetica')
      .text('This is proudly presented to', 0, 168, { align: 'center' });

    // Student Name
    doc.fillColor('#0f172a')
      .fontSize(30)
      .font('Helvetica-Bold')
      .text(studentName, 0, 202, { align: 'center' });

    doc.moveTo(width / 2 - 170, 244).lineTo(width / 2 + 170, 244).lineWidth(1).strokeColor('#94a3b8').stroke();

    // Skill details
    doc.fillColor('#334155')
      .fontSize(14)
      .font('Helvetica')
      .text(
        'for successfully completing all concepts, learning materials, and mastery quizzes in',
        0,
        266,
        { align: 'center' }
      );

    doc.fillColor('#1d4ed8')
      .fontSize(24)
      .font('Helvetica-Bold')
      .text(skillName, 0, 300, { align: 'center' });

    if (categoryName) {
      doc.fillColor('#64748b')
        .fontSize(13)
        .font('Helvetica')
        .text(`Category: ${categoryName}`, 0, 336, { align: 'center' });
    }

    // Tagline
    doc.fillColor('#475569')
      .fontSize(11)
      .font('Helvetica-Oblique')
      .text(
        '"Learn Your Way. Understand Every Concept. Test Your Knowledge. Grow Your Skills."',
        0,
        388,
        { align: 'center' }
      );

    // Footer metadata
    const formattedDate = new Date(issuedAt || Date.now()).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    doc.fillColor('#0f172a')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(`Issued On: ${formattedDate}`, 72, height - 104);

    doc.fillColor('#0f172a')
      .fontSize(11)
      .font('Helvetica-Bold')
      .text(`Verification Code: ${verificationCode}`, width - 310, height - 104);

    doc.end();
  });
}
