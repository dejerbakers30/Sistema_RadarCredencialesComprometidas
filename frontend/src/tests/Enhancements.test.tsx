import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import i18n from "@/i18n";
import { ThemeLanguageControls } from "@/components/common/ThemeLanguageControls";
import { ChatbotWidget } from "@/components/chatbot/ChatbotWidget";
import { useUIStore } from "@/stores/uiStore";
import { api } from "@/lib/api";

describe("ThemeLanguageControls", () => {
  beforeEach(async () => {
    useUIStore.setState({ theme: "light", sidebarOpen: true });
    await i18n.changeLanguage("es");
  });

  it("alterna entre tema claro y oscuro y persiste en uiStore", () => {
    render(<ThemeLanguageControls />);
    const themeBtn = screen.getByRole("button", { name: /activar tema oscuro/i });
    fireEvent.click(themeBtn);
    expect(useUIStore.getState().theme).toBe("dark");
  });

  it("cambia entre español e inglés sin recargar", async () => {
    render(<ThemeLanguageControls />);
    const langBtn = screen.getByRole("button", { name: /cambiar idioma/i });
    expect(langBtn).toHaveTextContent("ES");
    fireEvent.click(langBtn);
    await waitFor(() => expect(i18n.language).toBe("en"));
    expect(screen.getByRole("button", { name: /switch language/i })).toHaveTextContent("EN");
    await i18n.changeLanguage("es");
  });
});

describe("ChatbotWidget", () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await i18n.changeLanguage("es");
  });

  it("permite abrir el asistente, enviar mensajes escritos y manejar micrófono no soportado", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: { reply: "Hay 4 filtraciones registradas.", intent: "leaks", language: "es" },
    });

    render(<ChatbotWidget />);
    fireEvent.click(screen.getByRole("button", { name: /abrir asistente inteligente/i }));

    const input = screen.getByPlaceholderText(/escribe tu consulta/i);
    fireEvent.change(input, { target: { value: "¿Cuántas filtraciones hay?" } });
    fireEvent.click(screen.getByRole("button", { name: /enviar/i }));

    await waitFor(() => expect(postSpy).toHaveBeenCalledWith("/chatbot/ask", {
      message: "¿Cuántas filtraciones hay?",
      language: "es",
    }));
    expect(await screen.findByText("Hay 4 filtraciones registradas.")).toBeInTheDocument();

    // Probar manejo de error si el navegador no soporta SpeechRecognition
    fireEvent.click(screen.getByRole("button", { name: /activar micrófono/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/no soporta reconocimiento de voz/i);

    postSpy.mockRestore();
  });
});

