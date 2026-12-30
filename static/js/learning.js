/* Nút "Xem lời giải" bấm lần thứ hai chỉ ẩn/hiện lại khối đã tải, không gọi model lại.
   Luật này chỉ ba hàm aiExplain* dưới đây dùng nên về từ common.js (06-12): common.js
   không còn ai gọi nó nữa. `doneLabel` là chữ in sẵn trên nút, khôi phục khi thu gọn. */
function toggleBox(btn, box, doneLabel) {
  if (box.dataset.loaded) {
    box.classList.toggle('visible');
    var showing = box.classList.contains('visible');
    btn.innerHTML = doneLabel + (showing ? ' (ẩn/hiện)' : '');
    return true;
  }
  return false;
}

/* -----------------------------------------------------------------------
   AI explain: ba kiểu nút trên trang kết quả làm bài (submission_detail,
   submit_result). Trắc nghiệm gửi phương án đã chọn, tự luận để server đọc
   nguyên văn bài trong student_essays.
----------------------------------------------------------------------- */
function aiExplainBoth(btn, qid, selected) {
  var box = document.getElementById('ai-' + qid);
  if (!box) return;
  var label = '🤖 Xem lời giải AI';
  if (toggleBox(btn, box, label)) return;
  btn.disabled = true;
  btn.innerHTML = '⏳ Đang phân tích…';
  var url = selected
    ? '/ai/explain_stream?question_id=' + qid + '&selected=' + encodeURIComponent(selected)
    : '/ai/explain_essay_stream?question_id=' + qid;
  startSSE(url, box, btn, label);
}

function aiExplainMC(btn, qid, selected) {
  var box = document.getElementById('ai-' + qid);
  if (!box) return;
  var label = '🤖 Giải thích lời giải';
  if (toggleBox(btn, box, label)) return;
  btn.disabled = true;
  btn.innerHTML = '⏳ Đang phân tích…';
  var url = '/ai/explain_stream?question_id=' + qid
          + (selected ? '&selected=' + encodeURIComponent(selected) : '');
  startSSE(url, box, btn, label);
}

/* Bài tự luận không còn đi qua URL: lượt nộp đã lưu nguyên văn vào student_essays, nên
   server đọc lại từ DB theo question_id (bài dài hàng nghìn chữ, đưa vào query string là
   bị cắt và bị log lại). selected/bài viết đều để server tự lấy. */
function aiExplainEssay(btn, qid) {
  var box = document.getElementById('ai-' + qid);
  if (!box) return;
  var label = '🤖 Xem lời giải AI';
  if (toggleBox(btn, box, label)) return;
  btn.disabled = true;
  btn.innerHTML = '⏳ Đang phân tích…';
  startSSE('/ai/explain_essay_stream?question_id=' + qid, box, btn, label);
}

/* -----------------------------------------------------------------------
   Nút "Xem lý thuyết": mở popup chứa nội dung lý thuyết của bài học SGK câu hỏi.
   Nội dung đã lưu trong topic_lessons nên server phát lại ngay.
----------------------------------------------------------------------- */
var LESSON_MODAL_TITLE = '📖 Lý thuyết';

/* Ảnh SGK đính kèm bài học (topic_lessons.image), đặt trong #lesson-image.
   Hộp đó nằm NGOÀI #lesson-body vì body bị stream ghi đè innerHTML mỗi lần nhận
   chunk, ảnh chèn vào trong đó sẽ bị xoá mất. */
function lessonClearImage() {
  var holder = lessonEl('lesson-image');
  if (!holder) return;
  holder.innerHTML = '';
  holder.classList.add('d-none');
}

/* Đường dẫn một trang ảnh bài học SGK, tính từ `meta` — cùng hình với sự kiện SSE. Hai phía
   dùng chung số thứ tự trang `i`: ứng dụng mở tệp qua `/ai/lesson_image?topic_id=N&i=k`, còn
   bản demo tĩnh không có route đó, nên `tools/export_static_site.py::export_lesson_images` nén
   từng trang thành `bai-hoc/p/<tên tệp>.webp` và liệt kê đúng thứ tự trong `meta.image_files`
   (một trang sách dùng chung cho mấy bài học liền kề chỉ có MỘT bản trên mạng).
   Cờ DEMO_STATIC_LESSONS do chính tool xuất bật — ứng dụng thật không có cờ nên vẫn đi route. */
function lessonPageSrc(meta, i) {
  var files = (meta && meta.image_files) || [];
  if (window.DEMO_STATIC_LESSONS && files[i]) {
    return '/bai-hoc/p/' + encodeURIComponent(files[i]);
  }
  return '/ai/lesson_image?topic_id=' + encodeURIComponent(meta.lesson_topic_id) + '&i=' + i;
}

/* SSE báo sự kiện meta với số trang ảnh (image_count): chỉ khi bài học SGK có ảnh mới xin
   tải ảnh, vì mỗi trang ~100-200 KB không đi qua luồng chữ. Meta đến trước cả chữ đầu
   tiên nên ảnh hiện lên trong lúc AI còn đang soạn. Một bài học SGK dài nhiều trang nên
   mỗi trang là một thẻ <img>, xếp theo đúng thứ tự trang trong sách. */
function lessonShowImage(meta) {
  var holder = lessonEl('lesson-image');
  if (!holder || !meta || !meta.has_image || !meta.lesson_topic_id) return;
  var count = Math.max(1, parseInt(meta.image_count, 10) || 1);
  holder.innerHTML = '';
  for (var i = 0; i < count; i++) {
    var img = document.createElement('img');
    img.className = 'img-fluid border rounded mb-2';
    img.alt = 'Ảnh SGK, trang ' + (i + 1);
    img.src = lessonPageSrc(meta, i);
    holder.appendChild(img);
  }
  holder.classList.remove('d-none');
}

/* Nút "Mở lý thuyết" trên bản demo tĩnh: Pages không có `/ai/lesson_stream` nên luồng SSE
   rơi vào nhánh chặn AI và in câu "chưa phát hành" — trong khi bài học SGK vốn KHÔNG do AI
   soạn lúc mở: nó là chữ đã lưu + ảnh trang sách đã có sẵn trong `topic_lessons`.
   `export_lesson_images` đông lạnh đúng dữ liệu ấy thành `bai-hoc/<topic_id>.json` (cùng
   hình với sự kiện SSE `meta`: lesson_topic_id / has_image / image_count / text) nên demo
   hiện được nội dung thật, vẽ bằng đúng `fillSolutionBox` + `lessonShowImage` của ứng dụng.
   Bài học nào thiếu tệp thì nói rõ như mọi chức năng cần máy chủ khác trên demo. */
function openLessonLocal(url, box, btn, doneLabel, onDone, topicId) {
  fetch('/bai-hoc/' + encodeURIComponent(topicId) + '.json')
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; })
    .then(function (meta) {
      if (!meta || (!meta.text && !meta.image_count)) {
        startSSE(url, box, btn, doneLabel, '', function (gotText) {
          if (onDone) onDone(gotText);
        }, lessonShowImage);
        return;
      }
      box.classList.add('visible');
      fillSolutionBox(box, meta.text || '', meta);
      box.dataset.loaded = '1';
      btn.disabled = false;
      btn.innerHTML = doneLabel;
      lessonShowImage(meta);
      if (onDone) onDone(!!String(meta.text || '').trim(), meta.text || '', meta);
    });
}

/* Mở #modal-lesson (base.html) và stream bài học về khung #lesson-body.
   Hai lối vào dùng chung mạch này: theo câu hỏi (trang kết quả) và theo thẳng
   bài học (trang Học tập) — chỉ khác URL và tiêu đề popup. Mỗi lần mở đều quên
   ảnh của lần xem trước, để ảnh cũ không dính sang bài học SGK vừa xem.

   Hệ thống không còn soạn bài bằng AI: luồng SSE chỉ phát lại thứ đã có nên nút không
   đổi nhãn sau khi mở, và bài học SGK chưa có gì trả về một dòng chú thích chứ không phải
   bài đang viết dở. */
function openLessonModal(url, btn, doneLabel, title, onDone, topicId) {
  var modalEl = document.getElementById('modal-lesson');
  var box = document.getElementById('lesson-body');
  if (!modalEl || !box || !window.bootstrap || !bootstrap.Modal) return;
  var head = modalEl.querySelector('.modal-title');
  if (head) head.textContent = title || LESSON_MODAL_TITLE;
  delete box.dataset.loaded;
  box.innerHTML = '';
  lessonClearImage();
  var modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
  /* startSSE khoá trang bằng window.AIWait trong lúc chờ chữ về. Lớp phủ đó có
     z-index 2100, CAO HƠN modal-lesson (1075), nên nếu không đánh dấu thì nút Đóng
     của popup bấm không được đúng lúc người dùng muốn đợi. */
  modalEl.setAttribute('data-ai-wait-keep', '');
  modal.show();
  btn.disabled = true;
  btn.innerHTML = '⏳ Đang mở lý thuyết…';
  /* Bản demo có ảnh bài học SGK đã đông lạnh thì đọc tệp, không gọi máy chủ. */
  if (topicId && window.DEMO_STATIC_LESSONS) {
    openLessonLocal(url, box, btn, doneLabel, onDone, topicId);
    return;
  }
  startSSE(url, box, btn, doneLabel, '', function (gotText) {
    if (onDone) onDone(gotText);
  }, lessonShowImage);
}
/* Trang khác ("Giáo viên 1 kèm 1") gọi: mở popup lý thuyết của một bài ngay tại chỗ. */
window.openLessonTopic = function (btn) {
  if (!lessonEl('modal-lesson') || !window.bootstrap || !bootstrap.Modal) return false;
  showLessonTopic(btn);
  return true;
};

function showLesson(btn, qid) {
  openLessonModal('/ai/lesson_stream?question_id=' + qid, btn,
                  '📖 Xem lý thuyết', LESSON_MODAL_TITLE);
}

var LESSON_OPEN_LABEL = '📖 Mở lý thuyết';

/* Trang "Học tập" và trang Bài học SGK: mỗi hàng bài học mang data-topic-id + data-topic-name
   (Jinja escape sẵn), nên tham số không đi qua chuỗi JS nào cả. Hàng chưa có bài học lẫn
   ảnh SGK không có nút này — template đặt nhãn "Chúng tôi đang cập nhật lý thuyết này"
   (.lesson-soon) thay thế, nên popup chỉ có một nhãn duy nhất, không lật qua lật lại. */
function showLessonTopic(btn) {
  var tid = btn.getAttribute('data-topic-id') || '';
  var title = btn.getAttribute('data-topic-name') || LESSON_MODAL_TITLE;
  openLessonModal('/ai/lesson_stream?topic_id=' + encodeURIComponent(tid), btn,
                  btn.getAttribute('data-label') || LESSON_OPEN_LABEL, '📖 ' + title, null, tid);
}

/* Tra phần tử trong popup lý thuyết — dùng chung cho khung ảnh và khung nội dung. */
function lessonEl(id) { return document.getElementById(id); }

/* Enter trong ô trả lời một dòng không được kích hoạt nút submit mặc định của form.
   Chỉ chặn input/select (text, số, radio, ô phép tính tùy biến...); textarea và
   contenteditable/CKEditor giữ nguyên Enter để xuống dòng. Listener đặt trên document
   nên vẫn bắt được form và ô nhập được AJAX chèn vào sau khi trang đã tải. */
function guardAnswerFormEnter(ev) {
  if (ev.key !== 'Enter' || ev.isComposing || ev.keyCode === 229) return;
  var target = ev.target;
  if (!target || !target.closest) return;
  var field = target.closest('input, select');
  if (!field || !field.closest('form[data-answer-form]')) return;
  ev.preventDefault();
}

document.addEventListener('keydown', guardAnswerFormEnter, true);

/* Nút/ô có `data-act="…"` trong trang gọi vào đây (thay cho onclick nội tuyến — common.js, smActions). */
if (window.smActions) window.smActions({
  showLesson: function (el) { showLesson(el, Number(el.getAttribute('data-qid'))); },
  showLessonTopic: function (el) { showLessonTopic(el); }
});
