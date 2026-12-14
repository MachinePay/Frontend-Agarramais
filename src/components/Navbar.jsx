import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { memo, useEffect, useRef, useState } from "react";
import { ehEquipeOperacional, nomeCargo } from "../utils/cargos";
import { PontoNavbar } from "./PontoNavbar";

// memo: não tem props, então só redesenha quando muda usuário, rota ou
// alertas (antes redesenhava a cada tecla digitada em qualquer tela)
export const Navbar = memo(function Navbar() {
  const {
    usuario,
    logout,
    hasRole,
    alertasManutencaoCount,
    alertasCompactPayCount,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);

  const totalAlertasMenu = alertasManutencaoCount + alertasCompactPayCount;

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const isActive = (path) => location.pathname === path;

  const closeMenu = () => setIsMenuOpen(false);

  useEffect(() => {
    if (!isMenuOpen) return;
    const handleClickOutside = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target) &&
        menuButtonRef.current &&
        !menuButtonRef.current.contains(event.target)
      ) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () =>
      document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  // Cores explícitas: "primary"/"accent-yellow" não existem no Tailwind 4
  // deste projeto (o tailwind.config.js não é carregado)
  const linkClass = (path, alert = false) =>
    `flex min-h-12 items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors duration-150 ${
      alert
        ? "text-white animate-blink-alert"
        : isActive(path)
          ? "bg-amber-500 text-white shadow-lg"
          : "text-gray-300 hover:bg-white/10 hover:text-white"
    }`;

  // Mesmas regras de acesso de antes, agora agrupadas. Cada item só aparece
  // para quem pode abrir a tela (o PrivateRoute continua barrando).
  const role = usuario?.role;
  const admin = role === "ADMIN";
  const comercial = role === "COMERCIAL";
  const operacional = ehEquipeOperacional(role);
  const alertaMenu = {
    alert: totalAlertasMenu > 0,
    badge: totalAlertasMenu > 0 ? totalAlertasMenu : null,
  };

  const itensSoltos = [
    { to: "/", icon: "📊", label: "Dashboard", pode: !comercial },
    { to: "/bater-ponto", icon: "⏱️", label: "Bater ponto", pode: Boolean(usuario?.batePonto) },
    { to: "/calendario", icon: "📅", label: "Calendário", pode: admin },
    { to: "/minhas-tarefas", icon: "✅", label: "Minhas tarefas", pode: !admin },
  ].filter((item) => item.pode);

  const grupos = [
    {
      id: "operacional",
      icon: "🛠️",
      label: "Operacional",
      itens: [
        { to: "/movimentacoes", icon: "📦", label: "Movimentações", pode: !comercial },
        { to: "/manutencao", icon: "🛠️", label: "Manutenção", pode: !comercial },
        { to: "/historico-movimentacoes", icon: "🗂️", label: "Histórico de Movimentações", pode: hasRole("ADMIN", "OPERADOR_CHEFE") },
        { to: "/alertas", icon: "🚨", label: "Alertas", pode: hasRole("ADMIN", "OPERADOR_CHEFE"), ...alertaMenu },
        { to: "/notificacoes", icon: "🔔", label: "Notificações", pode: admin },
        { to: "/blynk", icon: "⚡", label: "Blynk · Trocadoras", pode: admin },
      ],
    },
    {
      id: "financeiro",
      icon: "💰",
      label: "Financeiro",
      itens: [
        { to: "/registrar-dinheiro", icon: "💰", label: "Registrar Dinheiro", pode: admin },
        { to: "/conferencia-dinheiro", icon: "🔎", label: "Conferência de Dinheiro", pode: admin },
        { to: "/machine-pay", icon: "💳", label: "Machine Pay", pode: hasRole("ADMIN", "MACHINEPAY") },
        { to: "/compact-pay", icon: "📟", label: "CompactPay", pode: hasRole("ADMIN", "MACHINEPAY") },
        { to: "/creditos-remotos", icon: "🎟️", label: "Vouchers Remotos", pode: admin },
      ],
    },
    {
      id: "estoque",
      icon: "📦",
      label: "Estoque e Compras",
      itens: [
        { to: "/estoque", icon: "📦", label: "Estoque", pode: hasRole("ADMIN", "OPERADOR_CHEFE") },
        { to: "/produtos", icon: "🧸", label: "Produtos", pode: !comercial && !operacional },
        { to: "/produtos-a-comprar", icon: "🛒", label: "Carrinho", pode: !comercial && (!operacional || role === "OPERADOR_CHEFE") },
        { to: "/analise-estoque", icon: "📋", label: "Estoque Detalhado", pode: admin },
      ],
    },
    {
      id: "cadastros",
      icon: "🗂️",
      label: "Cadastros",
      itens: [
        { to: "/maquinas", icon: "🎮", label: "Máquinas", pode: !comercial && !operacional },
        { to: "/lojas", icon: "🏪", label: "Lojas", pode: !comercial },
        { to: "/usuarios", icon: "👥", label: "Usuários", pode: admin },
        { to: "/controle-ponto", icon: "⏱️", label: "Controle de Ponto", pode: admin },
      ],
    },
    {
      id: "analise",
      icon: "📈",
      label: "Análise",
      itens: [
        { to: "/graficos", icon: "📈", label: "Gráficos", pode: admin },
        { to: "/relatorios", icon: "📄", label: "Relatórios", pode: admin },
      ],
    },
    {
      id: "comercial",
      icon: "🛍️",
      label: "Comercial",
      itens: [
        { to: "/transportadoras", icon: "🚚", label: "Transportadoras", pode: hasRole("ADMIN", "COMERCIAL") },
        { to: "/calculadora-pedidos", icon: "📦", label: "Calculadora de Pedidos", pode: hasRole("ADMIN", "COMERCIAL") },
        { to: "/pedidos-notas-fiscais", icon: "📑", label: "Pedidos e Notas Fiscais", pode: hasRole("ADMIN", "COMERCIAL") },
        { to: "/correios", icon: "📮", label: "Correios", pode: hasRole("ADMIN", "COMERCIAL") },
      ],
    },
    {
      id: "suporte",
      icon: "🆘",
      label: "Suporte",
      itens: [{ to: "/machine-pay-suporte", icon: "💳", label: "Machine Pay", pode: role === "SUPORTE" }],
    },
  ]
    .map((grupo) => ({ ...grupo, itens: grupo.itens.filter((item) => item.pode) }))
    .filter((grupo) => grupo.itens.length > 0);

  // Grupo da tela atual já vem aberto
  const [gruposAbertos, setGruposAbertos] = useState(() =>
    Object.fromEntries(
      grupos.filter((g) => g.itens.some((item) => item.to === location.pathname)).map((g) => [g.id, true]),
    ),
  );
  const alternarGrupo = (id) => setGruposAbertos((atual) => ({ ...atual, [id]: !atual[id] }));

  return (
    <nav className="relative bg-linear-to-r from-black via-gray-800 to-gray-900 text-white shadow-2xl border-b-4 border-amber-500 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20 gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuButtonRef}
              onClick={() => setIsMenuOpen((v) => !v)}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors shrink-0"
              aria-label="Abrir menu"
              aria-expanded={isMenuOpen}
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                {isMenuOpen ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                )}
              </svg>
            </button>

            <Link
              to="/"
              className="flex items-center group shrink-0"
              onClick={closeMenu}
            >
              <img
                src="https://res.cloudinary.com/docrd6tkk/image/upload/v1766765078/LogoAgarraMais_adqqlp.png"
                alt="Agarra Mais"
                className="h-12 sm:h-14 w-auto object-contain transition-transform duration-300 group-hover:scale-110"
                onError={(e) => {
                  e.target.style.display = "none";
                }}
              />
            </Link>
          </div>

          {/* Ponto (quem bate ponto e usa o resto do sistema; Girakids tem a
              tela própria) */}
          <div className="flex min-w-0 flex-1 justify-center">
            {usuario?.batePonto && usuario?.role !== "GIRAKIDS" && <PontoNavbar />}
          </div>

          {/* User Info e Logout */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:block text-right bg-white/5 px-4 py-2 rounded-lg border border-white/10">
              <div className="text-sm font-semibold text-white">
                {usuario?.nome}
              </div>
              <div className="text-xs text-amber-200 flex items-center justify-end gap-1">
                {usuario?.role === "ADMIN" ? (
                  <>
                    <svg
                      className="w-3 h-3"
                      fill="currentColor"
                      viewBox="0 0 20 20"
                    >
                      <path
                        fillRule="evenodd"
                        d="M5 2a1 1 0 011 1v1h1a1 1 0 010 2H6v1a1 1 0 01-2 0V6H3a1 1 0 010-2h1V3a1 1 0 011-1zm0 10a1 1 0 011 1v1h1a1 1 0 110 2H6v1a1 1 0 11-2 0v-1H3a1 1 0 110-2h1v-1a1 1 0 011-1zM12 2a1 1 0 01.967.744L14.146 7.2 17.5 9.134a1 1 0 010 1.732l-3.354 1.935-1.18 4.455a1 1 0 01-1.933 0L9.854 12.8 6.5 10.866a1 1 0 010-1.732l3.354-1.935 1.18-4.455A1 1 0 0112 2z"
                        clipRule="evenodd"
                      />
                    </svg>
                    Administrador
                  </>
                ) : (
                  nomeCargo(usuario?.role)
                )}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="bg-linear-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 px-4 sm:px-5 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 flex items-center gap-2"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* Menu: itens soltos + grupos que abrem e fecham */}
      {isMenuOpen && (
        <div
          ref={menuRef}
          className="absolute left-0 right-0 top-full border-t border-white/10 bg-neutral-950 shadow-2xl max-h-[calc(100vh-5rem)] overflow-y-auto"
        >
          <div className="mx-auto max-w-7xl space-y-3 px-4 py-3 sm:px-6 lg:px-8">
            {itensSoltos.length > 0 && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {itensSoltos.map((item) => (
                  <Link key={item.to} to={item.to} onClick={closeMenu} className={linkClass(item.to)}>
                    <span className="text-lg" aria-hidden="true">{item.icon}</span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {grupos.map((grupo) => {
                const aberto = Boolean(gruposAbertos[grupo.id]);
                const alertas = grupo.itens.reduce((total, item) => total + (item.badge || 0), 0);
                return (
                  <div key={grupo.id} className="overflow-hidden rounded-lg border border-white/10">
                    <button
                      type="button"
                      onClick={() => alternarGrupo(grupo.id)}
                      aria-expanded={aberto}
                      className="flex w-full items-center justify-between px-4 py-3 text-sm font-bold text-gray-200 transition-colors hover:bg-white/10"
                    >
                      <span className="flex items-center gap-3">
                        <span className="text-lg" aria-hidden="true">{grupo.icon}</span>
                        {grupo.label}
                        {alertas > 0 && !aberto && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                            {alertas}
                          </span>
                        )}
                      </span>
                      <span className={`text-xs transition-transform duration-200 ${aberto ? "rotate-90" : ""}`} aria-hidden="true">
                        ▶
                      </span>
                    </button>

                    {aberto && (
                      <div className="grid grid-cols-1 gap-2 border-t border-white/10 bg-black/20 p-3 sm:grid-cols-2 lg:grid-cols-3">
                        {grupo.itens.map((item) => (
                          <Link key={item.to} to={item.to} onClick={closeMenu} className={linkClass(item.to, item.alert)}>
                            <span className="text-lg" aria-hidden="true">{item.icon}</span>
                            <span className="flex-1 truncate">{item.label}</span>
                            {item.badge != null && (
                              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[10px] font-bold text-red-600 shadow">
                                {item.badge}
                              </span>
                            )}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Usuário (celular) */}
            <div className="border-t border-white/10 pt-3 md:hidden">
              <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
                <div className="truncate text-sm font-semibold text-white">{usuario?.nome}</div>
                <div className="mt-1 text-xs text-amber-200">{nomeCargo(usuario?.role)}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
});
