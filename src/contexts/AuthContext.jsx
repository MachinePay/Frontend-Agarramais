import {
  createContext,
  useCallback,
  useContext,
  useState,
  useEffect,
} from "react";
import api from "../services/api";
import { ehGestao, normalizarCargo } from "../utils/cargos";

export const AuthContext = createContext({});

// Só a contagem dos alertas (backend novo: { pendentes }; antigo: a lista)
const contarAlertas = (dados) => (Array.isArray(dados) ? dados.length : Number(dados?.pendentes || 0));

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alertasManutencaoCount, setAlertasManutencaoCount] = useState(0);
  const [alertasCompactPayCount, setAlertasCompactPayCount] = useState(0);

  useEffect(() => {
    const token = localStorage.getItem("token");
    const usuarioSalvo = localStorage.getItem("usuario");

    if (token && usuarioSalvo) {
      const salvo = JSON.parse(usuarioSalvo);
      setUsuario({ ...salvo, role: normalizarCargo(salvo.role) });
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    }

    setLoading(false);
  }, []);

  // Atualiza o cadastro salvo (ex.: o admin ligou o ponto depois do login)
  useEffect(() => {
    if (!localStorage.getItem("token")) return;
    api
      .get("/auth/perfil")
      .then(({ data }) => {
        if (!data?.id) return;
        const atualizado = {
          id: data.id,
          nome: data.nome,
          email: data.email,
          role: normalizarCargo(data.role),
          telefone: data.telefone,
          batePonto: Boolean(data.batePonto),
        };
        localStorage.setItem("usuario", JSON.stringify(atualizado));
        setUsuario(atualizado);
      })
      .catch(() => {
        // Silencioso: o 401 já é tratado no interceptor da API.
      });
  }, []);

  const atualizarAlertasManutencaoCount = useCallback(async () => {
    if (!ehGestao(usuario?.role)) return;
    try {
      const response = await api.get("/alertas-movimentacao", { params: { apenasContagem: 1 } });
      setAlertasManutencaoCount(contarAlertas(response.data));
    } catch {
      // Silencioso: não bloqueia a navegação por falha ao buscar alertas.
    }
  }, [usuario?.role]);

  useEffect(() => {
    if (!ehGestao(usuario?.role)) return;

    const buscar = async () => {
      try {
        const response = await api.get("/alertas-movimentacao", { params: { apenasContagem: 1 } });
        setAlertasManutencaoCount(contarAlertas(response.data));
      } catch {
        // Silencioso: não bloqueia a navegação por falha ao buscar alertas.
      }
    };

    // Alertas da conferência com a placa CompactPay (badge do menu).
    const buscarCompactPay = async () => {
      try {
        const response = await api.get("/manutencoes/alertas-compactpay", {
          params: { apenasContagem: 1 },
        });
        setAlertasCompactPayCount(Number(response.data?.pendentes || 0));
      } catch {
        // Silencioso, igual aos alertas de manutenção.
      }
    };

    buscar();
    buscarCompactPay();
    // Aba escondida não busca; ao voltar, atualiza na hora
    const intervalId = setInterval(() => {
      if (document.hidden) return;
      buscar();
      buscarCompactPay();
    }, 30000);
    const aoVoltar = () => {
      if (document.hidden) return;
      buscar();
      buscarCompactPay();
    };
    document.addEventListener("visibilitychange", aoVoltar);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [usuario?.role]);

  const login = async (email, senha) => {
    try {
      const response = await api.post("/auth/login", { email, senha });
      const { token, usuario: usuarioData } = response.data;

      localStorage.setItem("token", token);
      localStorage.setItem("usuario", JSON.stringify(usuarioData));
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;

      setUsuario(usuarioData);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || "Erro ao fazer login",
      };
    }
  };

  const registrar = async (nome, email, senha, telefone) => {
    try {
      const response = await api.post("/auth/registrar", {
        nome,
        email,
        senha,
        telefone,
      });
      const { token, usuario: usuarioData } = response.data;

      localStorage.setItem("token", token);
      localStorage.setItem("usuario", JSON.stringify(usuarioData));
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;

      setUsuario(usuarioData);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || "Erro ao registrar",
      };
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario");
    delete api.defaults.headers.common["Authorization"];
    setUsuario(null);
  };

  const isAdmin = () => usuario?.role === "ADMIN";

  const hasRole = (...roles) => roles.includes(usuario?.role);

  return (
    <AuthContext.Provider
      value={{
        usuario,
        loading,
        login,
        registrar,
        logout,
        isAdmin,
        hasRole,
        signed: !!usuario,
        alertasManutencaoCount: ehGestao(usuario?.role)
          ? alertasManutencaoCount
          : 0,
        atualizarAlertasManutencaoCount,
        alertasCompactPayCount: ehGestao(usuario?.role)
          ? alertasCompactPayCount
          : 0,
        setAlertasCompactPayCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de um AuthProvider");
  }
  return context;
}
