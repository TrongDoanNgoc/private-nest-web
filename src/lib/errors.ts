export type AppErrorCode =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'email_exists'
  | 'weak_password'
  | 'rate_limited'
  | 'same_password'
  | 'invalid_or_expired_token'
  | 'recovery_required'
  | 'invite_already_used'
  | 'cannot_request_self'
  | 'already_in_relationship'
  | 'inviter_already_in_relationship'
  | 'invite_accept_conflict'
  | 'role_required'
  | 'partner_role_required'
  | 'profile_not_ready'
  | 'memory_payload_conflict'
  | 'not_authenticated'
  | 'permission_denied'
  | 'network'
  | 'unknown'

export type AppError = {
  code: AppErrorCode
  message: string
}

const MESSAGES: Record<AppErrorCode, string> = {
  invalid_credentials: 'Email hoặc mật khẩu chưa đúng. Bạn thử lại nhé.',
  email_not_confirmed: 'Email này chưa được xác nhận. Mở hộp thư và bấm liên kết xác nhận trước.',
  email_exists: 'Email này đã có tài khoản Private Nest. Bạn đăng nhập thay vì tạo mới.',
  weak_password: 'Mật khẩu cần ít nhất 8 ký tự và không quá dễ đoán.',
  rate_limited: 'Bạn thao tác hơi nhanh. Chờ một lát rồi thử lại.',
  same_password: 'Mật khẩu mới cần khác mật khẩu hiện tại.',
  invalid_or_expired_token: 'Lời mời không còn hiệu lực hoặc đã hết hạn.',
  recovery_required:
    'Phiên đặt lại mật khẩu đã hết hạn hoặc không đúng. Mở lại liên kết trong email rồi thử lại nhé.',
  invite_already_used: 'Lời mời này đã được dùng cho một tài khoản khác.',
  cannot_request_self: 'Đây là lời mời của chính bạn. Hãy gửi cho người ấy.',
  already_in_relationship: 'Tài khoản này đã có người ghép đôi.',
  inviter_already_in_relationship: 'Người gửi lời mời đã ghép đôi với tài khoản khác.',
  invite_accept_conflict: 'Lời mời vừa thay đổi. Tải lại trang và thử lại.',
  role_required: 'Chọn bạn là Nam hay Nữ trước khi kết nối nhé.',
  partner_role_required:
    'Người ấy chưa chọn Nam hoặc Nữ trong Private Nest. Nhờ họ chọn trước nhé.',
  profile_not_ready: 'Hồ sơ tài khoản chưa sẵn sàng. Tải lại trang rồi thử lại nhé.',
  memory_payload_conflict:
    'Kỷ niệm đã được lưu với nội dung khác. Tải lại danh sách để xem bản đã lưu.',
  not_authenticated: 'Bạn cần đăng nhập để tiếp tục.',
  permission_denied: 'Bạn không còn quyền xem nội dung này.',
  network: 'Kết nối chưa ổn. Kiểm tra mạng rồi thử lại.',
  unknown: 'Đã có lỗi xảy ra. Bạn thử lại nhé.',
}

const EXACT_CODES: Record<string, AppErrorCode> = {
  invalid_credentials: 'invalid_credentials',
  email_not_confirmed: 'email_not_confirmed',
  email_exists: 'email_exists',
  user_already_exists: 'email_exists',
  weak_password: 'weak_password',
  over_email_send_rate_limit: 'rate_limited',
  over_request_rate_limit: 'rate_limited',
  same_password: 'same_password',
  invalid_or_expired_token: 'invalid_or_expired_token',
  recovery_required: 'recovery_required',
  invite_already_used: 'invite_already_used',
  cannot_request_self: 'cannot_request_self',
  already_in_relationship: 'already_in_relationship',
  inviter_already_in_relationship: 'inviter_already_in_relationship',
  invite_accept_conflict: 'invite_accept_conflict',
  role_required: 'role_required',
  partner_role_required: 'partner_role_required',
  profile_not_ready: 'profile_not_ready',
  memory_payload_conflict: 'memory_payload_conflict',
  memory_not_found_or_forbidden: 'permission_denied',
  not_authenticated: 'not_authenticated',
}

const CODE_BY_TEXT: Array<[string, AppErrorCode]> = [
  ['invalid login credentials', 'invalid_credentials'],
  ['invalid_credentials', 'invalid_credentials'],
  ['email not confirmed', 'email_not_confirmed'],
  ['email_not_confirmed', 'email_not_confirmed'],
  ['user already registered', 'email_exists'],
  ['email_exists', 'email_exists'],
  ['weak password', 'weak_password'],
  ['weak_password', 'weak_password'],
  ['rate limit', 'rate_limited'],
  ['over_email_send_rate_limit', 'rate_limited'],
  ['over_request_rate_limit', 'rate_limited'],
  ['same password', 'same_password'],
  ['same_password', 'same_password'],
  ['invalid_or_expired_token', 'invalid_or_expired_token'],
  ['invite_already_used', 'invite_already_used'],
  ['cannot_request_self', 'cannot_request_self'],
  ['inviter_already_in_relationship', 'inviter_already_in_relationship'],
  ['already_in_relationship', 'already_in_relationship'],
  ['invite_accept_conflict', 'invite_accept_conflict'],
  ['partner_role_required', 'partner_role_required'],
  ['role_required', 'role_required'],
  ['profile_not_ready', 'profile_not_ready'],
  ['memory_payload_conflict', 'memory_payload_conflict'],
  ['memory_not_found_or_forbidden', 'permission_denied'],
  ['not_authenticated', 'not_authenticated'],
  ['row-level security', 'permission_denied'],
  ['permission denied', 'permission_denied'],
  ['failed to fetch', 'network'],
  ['networkerror', 'network'],
]

export function toAppError(error: unknown): AppError {
  const raw = error as { code?: unknown; message?: unknown; status?: unknown } | null
  const rawCode = typeof raw?.code === 'string' ? raw.code.toLowerCase() : ''
  const exact = EXACT_CODES[rawCode]
  if (exact) {
    return { code: exact, message: MESSAGES[exact] }
  }

  const text = `${rawCode} ${typeof raw?.message === 'string' ? raw.message : ''}`.toLowerCase()

  for (const [needle, code] of CODE_BY_TEXT) {
    if (text.includes(needle)) {
      return { code, message: MESSAGES[code] }
    }
  }

  return { code: 'unknown', message: MESSAGES.unknown }
}
