import axios, { type AxiosRequestConfig } from 'axios';
import { message } from 'ant-design-vue';
import { useAuthStore } from '@/stores/auth';
import router from '@/router';

export interface ApiResponse<T = unknown> {
  result: number;
  msg: string;
  alg: string;
  datas: T;
}

const PUBLIC_URLS = ['/saleshub/user/login', '/saleshub/user/refresh'];

// ============ 错误提示去重 ============
/** 错误提示去重窗口(ms):窗口内的后续错误静默丢弃 */
const ERROR_MSG_INTERVAL = 1000;
/** 上一次弹出错误提示的时间戳 */
let lastErrorShownAt = 0;

/**
 * 弹出错误提示:多个请求并发失败时仅弹出最先到达的一个,
 * 窗口期内到达的其余错误不重复弹框
 */
const showErrorMessage = (msg: string) => {
  const now = Date.now();
  if (now - lastErrorShownAt < ERROR_MSG_INTERVAL) {
    return;
  }
  lastErrorShownAt = now;
  message.error(msg);
};

const instance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

instance.interceptors.request.use(
  (config) => {
    const authStore = useAuthStore();
    const isPublic = PUBLIC_URLS.some((u) => config.url?.includes(u));
    if (authStore.token && !isPublic) {
      config.headers.Authorization = `Bearer ${authStore.token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

instance.interceptors.response.use(
  (response) => {
    // 二进制文件响应(如 Excel 导出)不走统一 JSON 结构,直接透传由调用方处理
    if (response.config.responseType === 'blob') {
      return response;
    }
    const data = response.data as ApiResponse;
    if (data.result !== 0) {
      const msg = data.msg || '操作失败';
      showErrorMessage(msg);
      return Promise.reject(new Error(msg));
    }
    return response;
  },
  (error) => {
    const status: number | undefined = error?.response?.status;
    const code: string | undefined = error?.code;

    if (status === 401) {
      const authStore = useAuthStore();
      authStore.logout();
      const current = router.currentRoute.value;
      if (current.name !== 'Login') {
        showErrorMessage('登录过期，请重新登录');
        router.replace({
          name: 'Login',
          query: { redirect: current.fullPath },
        });
      }
      return Promise.reject(error);
    }

    if (code === 'ECONNABORTED') {
      showErrorMessage('请求超时，请稍后重试');
      return Promise.reject(error);
    }

    if (code === 'ERR_NETWORK') {
      showErrorMessage('网络连接异常，请检查网络');
      return Promise.reject(error);
    }

    const biz: ApiResponse | undefined = error?.response?.data;
    const msg = biz?.msg || `请求失败 (${status ?? 'unknown'})`;
    showErrorMessage(msg);
    return Promise.reject(error);
  },
);

export const http = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return instance.get<ApiResponse<T>>(url, config).then((res) => res.data);
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return instance.post<ApiResponse<T>>(url, data, config).then((res) => res.data);
  },
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return instance.put<ApiResponse<T>>(url, data, config).then((res) => res.data);
  },
  delete<T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return instance.delete<ApiResponse<T>>(url, config).then((res) => res.data);
  },
};

export { instance as request };
export default http;
