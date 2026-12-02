import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:5002/api" : "/api"),
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("devfolio_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || "";
    if (status === 401 && !url.includes("/auth/login") && !url.includes("/auth/change-password")) {
      localStorage.removeItem("devfolio_token");
      window.dispatchEvent(new Event("webnex:unauthorized"));
    }
    return Promise.reject(error);
  }
);

export default api;
