import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Navbar } from "../components/Navbar";
import api from "../services/api";
import { CARGOS, CARGOS_COM_LOJAS, CARGO_PONTO, ORDEM_CARGOS, nomeCargo } from "../utils/cargos";
import { MachinePayPermitidos } from "./usuarios/MachinePayPermitidos";
import { JornadaPonto } from "./usuarios/JornadaPonto";
import { JORNADA_PADRAO, calcularJornada, horaParaMinutos, minutosParaHora } from "../utils/ponto";

// Cargo que recebe máquinas Machine Pay liberadas no cadastro.
const CARGO_COM_MACHINE_PAY = "SUPORTE";

export function UsuarioForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = !!id;

  const [formData, setFormData] = useState({
    nome: "",
    email: "",
    senha: "",
    confirmarSenha: "",
    telefone: "",
    dataAdmissao: "",
    role: "OPERADOR",
    lojasPermitidas: [],
    machinePayPermitidos: [],
    ...JORNADA_PADRAO,
  });

  const [lojas, setLojas] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    carregarLojas();
    if (isEdit) {
      carregarUsuario();
    }
  }, [id]);

  const carregarLojas = async () => {
    try {
      const response = await api.get("/lojas");
      setLojas(response.data);
    } catch (error) {
      console.error("Erro ao carregar lojas:", error);
    }
  };

  const carregarUsuario = async () => {
    try {
      const response = await api.get(`/usuarios/${id}`);
      const usuario = response.data;

      setFormData({
        nome: usuario.nome,
        email: usuario.email,
        senha: "",
        confirmarSenha: "",
        telefone: usuario.telefone || "",
        dataAdmissao: usuario.dataAdmissao || "",
        role: usuario.role,
        lojasPermitidas: usuario.permissoesLojas?.map((p) => p.lojaId) || [],
        machinePayPermitidos:
          usuario.machinePayPermitidos?.map(({ sistema, posId, nome, usrId, origem }) => ({
            sistema,
            origem,
            posId,
            nome,
            usrId,
          })) || [],
        almocoMinutos: usuario.almocoMinutos ?? 60,
        diasTrabalho: usuario.diasTrabalho || JORNADA_PADRAO.diasTrabalho,
        horarioEntrada: usuario.horarioEntrada || JORNADA_PADRAO.horarioEntrada,
        // Cadastro antigo sem saída: entrada + horas por dia + almoço
        horarioSaida:
          usuario.horarioSaida ||
          minutosParaHora(
            horaParaMinutos(usuario.horarioEntrada || JORNADA_PADRAO.horarioEntrada) +
              (usuario.jornadaDiariaMinutos ?? 480) +
              (usuario.almocoMinutos ?? 60),
          ),
        batePonto: Boolean(usuario.batePonto),
        salario: usuario.salario ?? "",
      });
    } catch (error) {
      setError("Erro ao carregar usuário");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleLojaChange = (lojaId) => {
    const lojasAtuais = [...formData.lojasPermitidas];
    const index = lojasAtuais.indexOf(lojaId);

    if (index > -1) {
      lojasAtuais.splice(index, 1);
    } else {
      lojasAtuais.push(lojaId);
    }

    setFormData({ ...formData, lojasPermitidas: lojasAtuais });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    // Validações
    if (!isEdit && (!formData.senha || formData.senha.length < 6)) {
      setError("A senha deve ter no mínimo 6 caracteres");
      return;
    }

    if (!isEdit && formData.senha !== formData.confirmarSenha) {
      setError("As senhas não coincidem");
      return;
    }

    if (
      isEdit &&
      formData.senha &&
      formData.senha !== formData.confirmarSenha
    ) {
      setError("As senhas não coincidem");
      return;
    }

    if (
      CARGOS_COM_LOJAS.includes(formData.role) &&
      formData.lojasPermitidas.length === 0
    ) {
      setError(
        `${nomeCargo(formData.role)} precisa ter acesso a pelo menos uma loja`,
      );
      return;
    }

    const ehPonto = formData.role === CARGO_PONTO || formData.batePonto;
    if (ehPonto) {
      const jornada = calcularJornada(formData.horarioEntrada, formData.horarioSaida, formData.almocoMinutos);
      if (!formData.horarioEntrada || !formData.horarioSaida) {
        setError("Informe o horário de entrada e de saída");
        return;
      }
      if (jornada < 60 || jornada > 720) {
        setError("Entre a entrada e a saída (tirando o almoço) precisa dar entre 1h e 12h");
        return;
      }
      if (!formData.diasTrabalho.length) {
        setError("Marque pelo menos um dia de trabalho");
        return;
      }
    }

    setSubmitting(true);

    try {
      const data = {
        nome: formData.nome,
        email: formData.email,
        telefone: formData.telefone,
        role: formData.role,
        lojasPermitidas:
          CARGOS_COM_LOJAS.includes(formData.role)
            ? formData.lojasPermitidas
            : [],
        machinePayPermitidos:
          formData.role === CARGO_COM_MACHINE_PAY
            ? formData.machinePayPermitidos
            : [],
        batePonto: Boolean(formData.batePonto),
        dataAdmissao: formData.dataAdmissao || null,
        ...(ehPonto
          ? {
              jornadaDiariaMinutos: calcularJornada(formData.horarioEntrada, formData.horarioSaida, formData.almocoMinutos),
              almocoMinutos: Number(formData.almocoMinutos) || 0,
              diasTrabalho: formData.diasTrabalho,
              horarioEntrada: formData.horarioEntrada,
              horarioSaida: formData.horarioSaida,
              salario: formData.salario,
            }
          : {}),
      };

      // Só incluir senha se foi preenchida
      if (formData.senha) {
        data.senha = formData.senha;
      }

      if (isEdit) {
        await api.put(`/usuarios/${id}`, data);
      } else {
        await api.post("/usuarios", data);
      }

      navigate("/usuarios");
    } catch (error) {
      setError(
        error.response?.data?.error ||
          `Erro ao ${isEdit ? "atualizar" : "criar"} usuário`
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background-light">
        <Navbar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <button
            onClick={() => navigate("/usuarios")}
            className="text-gray-600 hover:text-gray-900 flex items-center"
          >
            ← Voltar
          </button>
        </div>

        <div className="card">
          <h1 className="text-2xl font-bold text-gray-900 mb-6">
            {isEdit ? "Editar Usuário" : "Novo Usuário"}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                {error}
              </div>
            )}

            {/* Dados Básicos */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                Dados Básicos
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    name="nome"
                    value={formData.nome}
                    onChange={handleChange}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email *
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Telefone
                  </label>
                  <input
                    type="tel"
                    name="telefone"
                    value={formData.telefone}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="(11) 99999-9999"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Data de admissão
                  </label>
                  <input
                    type="date"
                    name="dataAdmissao"
                    value={formData.dataAdmissao}
                    onChange={handleChange}
                    max={new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10)}
                    className="input-field"
                  />
                  <p className="mt-1 text-xs text-gray-500">Base das férias: 30 dias a cada 12 meses a partir desta data.</p>
                </div>
              </div>
            </div>

            {/* Senha */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                {isEdit ? "Alterar Senha (opcional)" : "Senha"}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Senha {!isEdit && "*"}
                  </label>
                  <input
                    type="password"
                    name="senha"
                    value={formData.senha}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="Mínimo 6 caracteres"
                    required={!isEdit}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Confirmar Senha {!isEdit && "*"}
                  </label>
                  <input
                    type="password"
                    name="confirmarSenha"
                    value={formData.confirmarSenha}
                    onChange={handleChange}
                    className="input-field"
                    required={!isEdit || formData.senha}
                  />
                </div>
              </div>
            </div>

            {/* Perfil */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                Perfil de Acesso
              </h2>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Tipo de Usuário *
                </label>
                <select
                  name="role"
                  value={formData.role}
                  onChange={handleChange}
                  className="input-field"
                  required
                >
                  {ORDEM_CARGOS.map((cargo) => (
                    <option key={cargo} value={cargo}>
                      {CARGOS[cargo].label}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-sm text-gray-500">
                  {CARGOS[formData.role]?.descricao}
                </p>
              </div>
            </div>

            {/* Lojas Permitidas (cargos que trabalham por loja) */}
            {CARGOS_COM_LOJAS.includes(formData.role) && (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Lojas Autorizadas *
                </h2>

                <div className="space-y-2 max-h-64 overflow-y-auto border border-gray-300 rounded-lg p-4">
                  {lojas.map((loja) => (
                    <label
                      key={loja.id}
                      className="flex items-center space-x-3 p-2 hover:bg-gray-50 rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={formData.lojasPermitidas.includes(loja.id)}
                        onChange={() => handleLojaChange(loja.id)}
                        className="h-4 w-4 text-primary focus:ring-primary border-gray-300 rounded"
                      />
                      <span className="text-gray-900">{loja.nome}</span>
                      <span className="text-sm text-gray-500">
                        {loja.cidade && `- ${loja.cidade}`}
                      </span>
                    </label>
                  ))}
                </div>

                {formData.lojasPermitidas.length > 0 && (
                  <p className="mt-2 text-sm text-gray-600">
                    {formData.lojasPermitidas.length} loja(s) selecionada(s)
                  </p>
                )}
              </div>
            )}

            {/* Ponto: qualquer perfil pode bater (Girakids sempre bate) */}
            {formData.role !== CARGO_PONTO && (
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-300 p-4 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={Boolean(formData.batePonto)}
                  onChange={(e) => setFormData((atual) => ({ ...atual, batePonto: e.target.checked }))}
                  className="mt-1 h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <span>
                  <span className="block font-semibold text-gray-900">⏱️ Bate ponto</span>
                  <span className="block text-sm text-gray-500">
                    Ganha o botão “Bater ponto” no menu e aparece no controle de ponto. Faltas só contam a partir do dia em que
                    for ligado.
                  </span>
                </span>
              </label>
            )}
            {(formData.role === CARGO_PONTO || formData.batePonto) && (
              <JornadaPonto
                valor={formData}
                aoMudar={(mudancas) => setFormData((atual) => ({ ...atual, ...mudancas }))}
              />
            )}

            {/* Máquinas Machine Pay liberadas (suporte) */}
            {formData.role === CARGO_COM_MACHINE_PAY && (
              <MachinePayPermitidos
                value={formData.machinePayPermitidos}
                onChange={(machinePayPermitidos) =>
                  setFormData((atual) => ({ ...atual, machinePayPermitidos }))
                }
              />
            )}

            {/* Botões */}
            <div className="flex justify-end space-x-4 pt-6 border-t">
              <button
                type="button"
                onClick={() => navigate("/usuarios")}
                className="btn-outline"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting
                  ? isEdit
                    ? "Salvando..."
                    : "Criando..."
                  : isEdit
                  ? "Salvar Alterações"
                  : "Criar Usuário"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
