import { Alert, Platform, Share } from 'react-native';

export function showAlert(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }
  Alert.alert(title, message);
}

export function showConfirm(
  title: string,
  message: string,
  onConfirm: () => void | Promise<void>,
  options?: { confirmText?: string; cancelText?: string; destructive?: boolean },
): void {
  const confirmText = options?.confirmText ?? 'Confirmar';
  const cancelText = options?.cancelText ?? 'Cancelar';

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const accepted = window.confirm(`${title}\n\n${message}`);
      if (accepted) {
        void onConfirm();
      }
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    {
      text: confirmText,
      style: options?.destructive ? 'destructive' : 'default',
      onPress: () => {
        void onConfirm();
      },
    },
  ]);
}

export async function shareText(message: string, title?: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: message });
        return;
      } catch {
        // User cancelled or share not permitted; fall back to clipboard
      }
    }
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(message);
      showAlert('Copiado al portapapeles', 'El texto se copió para que puedas compartirlo.');
      return;
    }
    showAlert(title || 'Compartir', message);
    return;
  }

  await Share.share({ title, message });
}
