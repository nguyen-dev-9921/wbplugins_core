import type { AdminAuthService } from '#modules/admin/admin-auth.service';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '#modules/admin/password';
import { askSecret } from './password-prompt';
import { UsageError } from './usage-error';

export const ACCOUNT_USAGE = `  account-create <email>                         Tạo tài khoản trang admin (hỏi mật khẩu)
  account-password <email>                       Đổi mật khẩu trang admin
  account-list                                   Liệt kê tài khoản trang admin`;

async function askNewPassword(): Promise<string> {
  const password = await askSecret(`Mật khẩu (ít nhất ${String(PASSWORD_MIN_LENGTH)} ký tự): `);
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new UsageError(`Mật khẩu phải có ít nhất ${String(PASSWORD_MIN_LENGTH)} ký tự`);
  }
  if ((await askSecret('Nhập lại mật khẩu: ')) !== password) {
    throw new UsageError('Hai lần nhập không giống nhau');
  }
  return password;
}

function requireEmail(email: string | undefined): string {
  if (!email?.includes('@')) throw new UsageError('Cần email hợp lệ');
  return email;
}

export async function runAccountCommand(
  auth: AdminAuthService,
  command: string,
  rawEmail: string | undefined,
): Promise<boolean> {
  switch (command) {
    case 'account-create': {
      const email = requireEmail(rawEmail);
      const isCreated = await auth.createAccount(email, await askNewPassword());
      console.log(isCreated ? `Đã tạo tài khoản ${email}.` : `${email} đã có tài khoản.`);
      return true;
    }
    case 'account-password': {
      const email = requireEmail(rawEmail);
      const isChanged = await auth.changePassword(email, await askNewPassword());
      console.log(isChanged ? `Đã đổi mật khẩu ${email}.` : `Không có tài khoản ${email}.`);
      return true;
    }
    case 'account-list': {
      const emails = await auth.listEmails();
      console.log(emails.length === 0 ? 'Chưa có tài khoản nào.' : emails.join('\n'));
      return true;
    }
    default:
      return false;
  }
}
