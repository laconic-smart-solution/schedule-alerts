import { daysBetween, toBangkok, toUtcMs } from './time.js';

// key: [English, Thai]
const TEXT = {
  'app.name': ['Schedule Alerts', 'ระบบแจ้งเตือนกำหนดการ'],
  'nav.dashboard': ['Dashboard', 'ภาพรวม'],
  'nav.deadlines': ['All dates', 'กำหนดการทั้งหมด'],
  'nav.customers': ['Customers', 'ลูกค้า'],
  'nav.alerts': ['Alerts', 'การแจ้งเตือน'],
  'nav.users': ['Staff', 'พนักงาน'],
  'nav.types': ['Date types', 'ประเภทกำหนดการ'],
  'nav.history': ['History', 'ประวัติ'],
  'nav.account': ['My account', 'บัญชีของฉัน'],
  'nav.logout': ['Sign out', 'ออกจากระบบ'],
  'nav.skip': ['Skip to content', 'ข้ามไปยังเนื้อหา'],
  'lang.other': ['ภาษาไทย', 'English'],

  'login.title': ['Sign in', 'เข้าสู่ระบบ'],
  'login.wrong': ['Email or password is not correct.', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'],
  'login.blocked': ['Too many wrong passwords. Try again in 15 minutes.', 'ใส่รหัสผ่านผิดหลายครั้ง กรุณาลองใหม่ใน 15 นาที'],
  'setup.title': ['Create the first admin', 'สร้างผู้ดูแลระบบคนแรก'],
  'setup.help': ['The setup code is shown in the window where the app is running.', 'รหัสตั้งค่าแสดงอยู่ในหน้าต่างที่เปิดโปรแกรมนี้'],
  'setup.code': ['Setup code', 'รหัสตั้งค่า'],
  'setup.badCode': ['The setup code is not correct.', 'รหัสตั้งค่าไม่ถูกต้อง'],

  'field.name': ['Name', 'ชื่อ'],
  'field.email': ['Email', 'อีเมล'],
  'field.password': ['Password', 'รหัสผ่าน'],
  'field.passwordHelp': ['At least 10 characters.', 'อย่างน้อย 10 ตัวอักษร'],
  'field.currentPassword': ['Current password', 'รหัสผ่านปัจจุบัน'],
  'field.newPassword': ['New password', 'รหัสผ่านใหม่'],
  'field.nationality': ['Nationality', 'สัญชาติ'],
  'field.phone': ['Phone', 'โทรศัพท์'],
  'field.passport_no': ['Passport number', 'เลขหนังสือเดินทาง'],
  'field.passport_expiry': ['Passport expiry date', 'วันหมดอายุหนังสือเดินทาง'],
  'field.visa_type': ['Visa type', 'ประเภทวีซ่า'],
  'field.visa_expiry': ['Visa expiry date', 'วันหมดอายุวีซ่า'],
  'field.expiryHelp': ['Alerts are set up from this date.', 'ระบบจะตั้งการแจ้งเตือนจากวันที่นี้'],
  'field.staff': ['Responsible staff', 'ผู้รับผิดชอบ'],
  'field.notes': ['Notes', 'หมายเหตุ'],
  'field.type': ['Type', 'ประเภท'],
  'field.customer': ['Customer', 'ลูกค้า'],
  'field.title': ['Details', 'รายละเอียด'],
  'field.titleHelp': ['For example: contract meeting with ABC Co.', 'เช่น ประชุมเรื่องสัญญากับบริษัท ABC'],
  'field.date': ['Date', 'วันที่'],
  'field.time': ['Time', 'เวลา'],
  'field.timeHelp': ['Leave empty for a whole-day date. Alerts in hours then come at 08:00 that day.', 'เว้นว่างได้ถ้าเป็นทั้งวัน การแจ้งเตือนแบบชั่วโมงจะแจ้งเวลา 08:00 ของวันนั้น'],
  'field.optional': ['optional', 'ไม่บังคับ'],
  'field.role': ['Role', 'สิทธิ์'],
  'field.active': ['Can sign in', 'เข้าใช้งานได้'],
  'field.choose': ['Choose', 'โปรดเลือก'],
  'field.none': ['None', 'ไม่มี'],
  'field.noStaff': ['No one (alerts go to admins)', 'ไม่ระบุ (แจ้งเตือนผู้ดูแลระบบ)'],
  'field.sameStaff': ["Customer's staff member, or admins", 'ผู้รับผิดชอบลูกค้า หรือผู้ดูแลระบบ'],
  'role.admin': ['Admin', 'ผู้ดูแลระบบ'],
  'role.staff': ['Staff', 'พนักงาน'],

  'action.save': ['Save', 'บันทึก'],
  'action.back': ['Back', 'กลับ'],
  'action.edit': ['Edit', 'แก้ไข'],
  'action.done': ['Done', 'เสร็จแล้ว'],
  'action.cancelDate': ['Cancel this date', 'ยกเลิกกำหนดการนี้'],
  'action.reopen': ['Reopen', 'เปิดใหม่'],
  'action.addCustomer': ['Add customer', 'เพิ่มลูกค้า'],
  'action.addDate': ['Add date', 'เพิ่มกำหนดการ'],
  'action.addUser': ['Add staff member', 'เพิ่มพนักงาน'],
  'action.addType': ['Add date type', 'เพิ่มประเภท'],
  'action.archive': ['Archive', 'จัดเก็บ'],
  'action.restore': ['Restore', 'นำกลับมา'],
  'action.search': ['Search', 'ค้นหา'],
  'action.show': ['Show', 'แสดง'],
  'action.markRead': ['Mark as read', 'อ่านแล้ว'],
  'action.markAllRead': ['Mark all as read', 'อ่านแล้วทั้งหมด'],
  'action.recalculate': ['Recalculate next date', 'คำนวณวันถัดไปใหม่'],

  'group.overdue': ['Overdue', 'เลยกำหนด'],
  'group.today': ['Today', 'วันนี้'],
  'group.week': ['Next 7 days', 'ภายใน 7 วัน'],
  'group.month': ['Next 30 days', 'ภายใน 30 วัน'],
  'group.empty': ['Nothing here.', 'ไม่มีรายการ'],
  'filter.who': ['Whose', 'ของใคร'],
  'filter.everyone': ['Everyone', 'ทุกคน'],
  'filter.mine': ['Mine', 'ของฉัน'],
  'filter.allTypes': ['All types', 'ทุกประเภท'],
  'filter.status': ['Status', 'สถานะ'],
  'dash.clear': ['Nothing is overdue or due in the next 30 days.', 'ไม่มีรายการเลยกำหนดหรือครบกำหนดภายใน 30 วัน'],
  'dash.later': ['See all dates, including later ones', 'ดูกำหนดการทั้งหมด รวมถึงหลังจากนี้'],
  'notice.noEmail': ['Email is not set up, so alerts appear only in this app. See README.md for the steps.', 'ยังไม่ได้ตั้งค่าอีเมล การแจ้งเตือนจึงแสดงในระบบนี้เท่านั้น ดูขั้นตอนใน README.md'],

  'notice.failing': ['Some alert emails could not be sent ({n}). The app keeps trying for a day. The reason is under History.', 'อีเมลแจ้งเตือนบางส่วนส่งไม่สำเร็จ ({n}) ระบบจะลองส่งต่ออีกหนึ่งวัน ดูสาเหตุได้ที่ประวัติ'],

  'status.open': ['Open', 'รอดำเนินการ'],
  'status.done': ['Done', 'เสร็จแล้ว'],
  'status.cancelled': ['Cancelled', 'ยกเลิก'],
  'status.archived': ['Archived', 'จัดเก็บแล้ว'],
  'status.inactive': ['Cannot sign in', 'เข้าใช้งานไม่ได้'],
  'status.hidden': ['Hidden', 'ซ่อนอยู่'],

  'left.today': ['today', 'วันนี้'],
  'left.tomorrow': ['tomorrow', 'พรุ่งนี้'],
  'left.days': ['in {n} days', 'อีก {n} วัน'],
  'left.hours': ['in {n} hours', 'อีก {n} ชั่วโมง'],
  'left.minutes': ['in {n} minutes', 'อีก {n} นาที'],
  'left.passed': ['time has passed', 'เลยเวลาแล้ว'],
  'left.overdue1': ['1 day overdue', 'เลยกำหนด 1 วัน'],
  'left.overdue': ['{n} days overdue', 'เลยกำหนด {n} วัน'],

  'customers.empty': ['No customers found.', 'ไม่พบลูกค้า'],
  'customers.archived': ['Archived customers', 'ลูกค้าที่จัดเก็บแล้ว'],
  'customers.current': ['Current customers', 'ลูกค้าปัจจุบัน'],
  'customers.noAlert': ['No alerts', 'ไม่มีการแจ้งเตือน'],
  'customers.dates': ['Dates', 'กำหนดการ'],
  'customers.closed': ['Finished and cancelled', 'เสร็จแล้วและยกเลิก'],
  'customers.details': ['Customer details', 'ข้อมูลลูกค้า'],
  'archive.title': ['Archive {name}?', 'จัดเก็บ {name} ใช่ไหม'],
  'archive.help': ['The customer leaves the list, and alerts stop for {n} open dates. You can restore them later from Archived customers.', 'ลูกค้าจะไม่แสดงในรายการ และการแจ้งเตือนของกำหนดการที่เปิดอยู่ {n} รายการจะหยุด คุณนำกลับมาได้จากลูกค้าที่จัดเก็บแล้ว'],
  'cancel.title': ['Cancel this date?', 'ยกเลิกกำหนดการนี้ใช่ไหม'],
  'cancel.help': ['Its alerts stop. You can reopen it later.', 'การแจ้งเตือนจะหยุด คุณสามารถเปิดใหม่ภายหลังได้'],
  'done.title': ['Mark as done', 'ทำเครื่องหมายว่าเสร็จแล้ว'],
  'done.completed': ['Completed on', 'วันที่ดำเนินการเสร็จ'],
  'done.next': ['Next date', 'กำหนดครั้งถัดไป'],
  'done.nextHelp': ['Leave empty if there is no next date.', 'เว้นว่างไว้ถ้าไม่มีครั้งถัดไป'],
  'done.reportHelp': ['This is only a suggestion. Use the date on the immigration receipt. Leaving and re-entering Thailand restarts the 90 days.', 'วันที่นี้เป็นเพียงคำแนะนำ โปรดใช้วันที่ในใบรับของตรวจคนเข้าเมือง การออกและกลับเข้าประเทศไทยจะเริ่มนับ 90 วันใหม่'],
  'done.checked': ['I checked this next date', 'ฉันตรวจสอบวันที่ครั้งถัดไปแล้ว'],

  'alerts.empty': ['No alerts yet.', 'ยังไม่มีการแจ้งเตือน'],
  'alerts.new': ['New', 'ใหม่'],
  'types.help': ['Changes apply to every open date of this type.', 'การเปลี่ยนแปลงมีผลกับกำหนดการที่เปิดอยู่ทุกรายการของประเภทนี้'],
  'types.name_en': ['English name', 'ชื่อภาษาอังกฤษ'],
  'types.name_th': ['Thai name', 'ชื่อภาษาไทย'],
  'types.when': ['Alert this long before', 'แจ้งเตือนล่วงหน้า'],
  'types.whenHelp': ['Leave a row empty to remove it. Save to get more rows.', 'เว้นแถวว่างเพื่อลบ บันทึกเพื่อเพิ่มแถว'],
  'types.amount': ['Number', 'จำนวน'],
  'types.unit': ['Unit', 'หน่วย'],
  'types.repeat': ['Repeats after (days)', 'ทำซ้ำทุก (วัน)'],
  'types.repeatHelp': ['The app suggests the next date when one is done.', 'ระบบจะแนะนำวันถัดไปเมื่อดำเนินการเสร็จ'],
  'types.active': ['Show when adding dates', 'แสดงเมื่อเพิ่มกำหนดการ'],
  'unit.days': ['days', 'วัน'],
  'unit.hours': ['hours', 'ชั่วโมง'],
  'users.passwordHelp': ['Leave empty to keep the current password. A new one signs this person out.', 'เว้นว่างเพื่อใช้รหัสผ่านเดิม หากเปลี่ยน ผู้ใช้จะต้องเข้าสู่ระบบใหม่'],
  'users.newPasswordHelp': ['At least 10 characters. Ask them to change it under My account.', 'อย่างน้อย 10 ตัวอักษร โปรดให้ผู้ใช้เปลี่ยนเองที่บัญชีของฉัน'],
  'history.changes': ['Changes', 'การเปลี่ยนแปลง'],
  'history.failed': ['Emails that could not be sent', 'อีเมลที่ส่งไม่สำเร็จ'],
  'history.when': ['When', 'เมื่อ'],
  'history.who': ['Who', 'ใคร'],
  'history.what': ['What', 'อะไร'],
  'history.details': ['Details', 'รายละเอียด'],
  'history.reason': ['Reason', 'สาเหตุ'],
  'audit.create': ['Added', 'เพิ่ม'],
  'audit.update': ['Changed', 'แก้ไข'],
  'audit.archive': ['Archived', 'จัดเก็บ'],
  'audit.restore': ['Restored', 'นำกลับมา'],
  'audit.done': ['Done', 'เสร็จแล้ว'],
  'audit.cancel': ['Cancelled', 'ยกเลิก'],
  'audit.reopen': ['Reopened', 'เปิดใหม่'],
  'entity.customer': ['customer', 'ลูกค้า'],
  'entity.deadline': ['date', 'กำหนดการ'],
  'entity.type': ['date type', 'ประเภทกำหนดการ'],
  'entity.user': ['staff member', 'พนักงาน'],

  'error.title': ['Please check the form', 'กรุณาตรวจสอบแบบฟอร์ม'],
  'error.required': ['{field} is required.', 'กรุณากรอก{field}'],
  'error.date': ['{field}: this date is not valid. Use a year such as 2027, not 2570.', '{field}: วันที่ไม่ถูกต้อง โปรดใช้ปี ค.ศ. เช่น 2027 ไม่ใช่ 2570'],
  'error.time': ['The time is not valid.', 'เวลาไม่ถูกต้อง'],
  'error.future': ['The completed date cannot be in the future.', 'วันที่ดำเนินการเสร็จต้องไม่เป็นวันในอนาคต'],
  'error.nextDate': ['The next date must be after the completed date.', 'กำหนดครั้งถัดไปต้องอยู่หลังวันที่ดำเนินการเสร็จ'],
  'error.check': ['Check the next date and tick the box, or clear the date.', 'ตรวจสอบกำหนดครั้งถัดไปแล้วติ๊กช่อง หรือลบวันที่ออก'],
  'error.duplicate': ['This customer already has an open date of this type. Edit that one instead.', 'ลูกค้ารายนี้มีกำหนดการประเภทนี้เปิดอยู่แล้ว โปรดแก้ไขรายการเดิม'],
  'error.stale': ['Someone changed this while your form was open, so nothing was saved. These are the current details. Make your change again.', 'มีผู้อื่นแก้ไขรายการนี้ขณะที่คุณเปิดแบบฟอร์มอยู่ จึงยังไม่ได้บันทึก ด้านล่างคือข้อมูลปัจจุบัน โปรดแก้ไขอีกครั้ง'],
  'error.archived': ['This customer is archived.', 'ลูกค้ารายนี้ถูกจัดเก็บแล้ว'],
  'error.choice': ['Choose a valid {field}.', 'โปรดเลือก{field}ที่ถูกต้อง'],
  'error.password': ['The password needs at least 10 characters.', 'รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร'],
  'error.currentPassword': ['The current password is not correct.', 'รหัสผ่านปัจจุบันไม่ถูกต้อง'],
  'error.email': ['The email address is not valid.', 'อีเมลไม่ถูกต้อง'],
  'error.emailUsed': ['This email address is already used.', 'อีเมลนี้มีผู้ใช้แล้ว'],
  'error.lastAdmin': ['At least one active admin is needed.', 'ต้องมีผู้ดูแลระบบที่ใช้งานได้อย่างน้อยหนึ่งคน'],
  'error.timing': ['Add at least one alert. Use whole numbers up to 730 days or 72 hours.', 'เพิ่มการแจ้งเตือนอย่างน้อยหนึ่งรายการ ใช้จำนวนเต็มไม่เกิน 730 วัน หรือ 72 ชั่วโมง'],
  'error.repeat': ['Repeat days must be a whole number from 1 to 3650.', 'จำนวนวันทำซ้ำต้องเป็นจำนวนเต็ม 1 ถึง 3650'],
  'error.404': ['This page was not found.', 'ไม่พบหน้านี้'],
  'error.403': ['You do not have access to this.', 'คุณไม่มีสิทธิ์เข้าถึงส่วนนี้'],
  'error.400': ['This request could not be used. Go back and try again.', 'ไม่สามารถดำเนินการได้ โปรดกลับไปลองอีกครั้ง'],
  'error.500': ['Something went wrong. Your change was not saved.', 'เกิดข้อผิดพลาด ยังไม่ได้บันทึกการเปลี่ยนแปลง'],

  'email.hello': ['Hello {name},', 'สวัสดีคุณ{name}'],
  'email.open': ['Open it', 'เปิดดู'],
  'email.done': ['Overdue items alert every day until they are marked done.', 'รายการที่เลยกำหนดจะแจ้งเตือนทุกวันจนกว่าจะทำเครื่องหมายว่าเสร็จแล้ว'],
};

const pick = (i) => Object.fromEntries(Object.entries(TEXT).map(([k, v]) => [k, v[i]]));
export const dictionaries = { en: pick(0), th: pick(1) };

export function t(lang, key, params = {}) {
  const text = dictionaries[lang]?.[key];
  if (text === undefined) throw new Error(`Missing text: ${lang} ${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '');
}

const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  th: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
};
export function formatDate(lang, date) {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[lang][m - 1]} ${y}`;
}
export const formatDue = (lang, date, time) => formatDate(lang, date) + (time ? `, ${time}` : '');

export function timeLeft(lang, dueDate, dueTime, nowMs) {
  const days = daysBetween(toBangkok(nowMs).date, dueDate);
  if (days === -1) return t(lang, 'left.overdue1');
  if (days < 0) return t(lang, 'left.overdue', { n: -days });
  if (days === 1) return t(lang, 'left.tomorrow');
  if (days > 1) return t(lang, 'left.days', { n: days });
  if (!dueTime) return t(lang, 'left.today');
  const minutes = Math.ceil((toUtcMs(dueDate, dueTime) - nowMs) / 60_000);
  if (minutes < 0) return t(lang, 'left.passed');
  return minutes < 120 ? t(lang, 'left.minutes', { n: minutes }) : t(lang, 'left.hours', { n: Math.floor(minutes / 60) });
}
