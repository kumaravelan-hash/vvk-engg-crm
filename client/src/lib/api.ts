const API_BASE = '/api';

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  [key: string]: any;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem('vvk_engg_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({
    success: false,
    message: `Server returned ${response.status}`,
  }));

  if (!response.ok) {
    if (response.status === 401 && !endpoint.includes('/auth/login')) {
      localStorage.removeItem('vvk_engg_token');
      localStorage.removeItem('vvk_engg_user');
      window.location.href = '/login';
    }
    throw new Error(data.message || `Request failed with status ${response.status}`);
  }

  return data;
}

export async function uploadFile(file: File): Promise<string> {
  const token = localStorage.getItem('vvk_engg_token');
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE}/payments/upload-bill`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.message || 'File upload failed');
  }

  return data.url;
}
