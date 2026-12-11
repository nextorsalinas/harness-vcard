import React, { Component } from 'react';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
    this.navigate = props.navigate; // Guardar la función de navegación
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidMount() {
    if (this.state.hasError) {
      // Redirigir a inicio después de 2 segundos
      setTimeout(() => {
        this.navigate('/');
      }, 2000);
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error en componente:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-4xl font-bold text-red-600 mb-4">¡Ups! Algo salió mal</h1>
            <p className="text-gray-600 mb-4">Redirigiendo a inicio en 2 segundos...</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
