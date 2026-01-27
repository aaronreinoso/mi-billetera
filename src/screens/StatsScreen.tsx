import React, { useState, useCallback } from 'react';
import { StyleSheet, View, Text, ScrollView, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';

export default function StatsScreen() {
  const [categoryStats, setCategoryStats] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchStats = async () => {
    setLoading(true);
    const currentMonth = new Date().getMonth();

    // 1. Traemos TODOS los gastos
    const { data, error } = await supabase
      .from('expenses')
      .select('amount, categories (name, icon, color)'); // Asumiendo que categories tiene nombre e icono

    if (!error && data) {
      // 2. Agrupar y Sumar en Javascript
      const stats: any = {};
      let totalSum = 0;

      data.forEach((item: any) => {
        // (Aquí podrías filtrar por mes si quisieras)
        const catName = item.categories?.name || 'Otros';
        const amount = Number(item.amount);
        
        if (!stats[catName]) {
          stats[catName] = {
            name: catName,
            icon: item.categories?.icon || 'help',
            total: 0,
            count: 0
          };
        }
        stats[catName].total += amount;
        stats[catName].count += 1;
        totalSum += amount;
      });

      // 3. Convertir a Array y ordenar del más caro al más barato
      const statsArray = Object.values(stats)
        .sort((a: any, b: any) => b.total - a.total); // Orden descendente

      setCategoryStats(statsArray);
      setTotal(totalSum);
    }
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchStats();
    }, [])
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Gastos por Categoría</Text>
        <Text style={styles.totalLabel}>Total Acumulado</Text>
        <Text style={styles.totalAmount}>${total.toFixed(2)}</Text>
      </View>

      <ScrollView 
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchStats} />}
      >
        {categoryStats.map((cat: any, index) => {
          // Calculamos el porcentaje para el ancho de la barra
          const percentage = total > 0 ? (cat.total / total) * 100 : 0;
          
          return (
            <View key={index} style={styles.card}>
              <View style={styles.row}>
                {/* Icono */}
                <View style={styles.iconContainer}>
                  <Ionicons name={cat.icon} size={20} color="#555" />
                </View>
                
                {/* Info Texto */}
                <View style={styles.info}>
                  <Text style={styles.catName}>{cat.name}</Text>
                  <Text style={styles.count}>{cat.count} transacciones</Text>
                </View>
                
                {/* Monto y Porcentaje */}
                <View style={styles.amountContainer}>
                  <Text style={styles.amount}>${cat.total.toFixed(2)}</Text>
                  <Text style={styles.percentage}>{percentage.toFixed(1)}%</Text>
                </View>
              </View>

              {/* BARRA DE PROGRESO VISUAL */}
              <View style={styles.progressBarBackground}>
                <View style={[styles.progressBarFill, { width: `${percentage}%` }]} />
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    padding: 24,
    backgroundColor: '#fff',
    paddingTop: 60,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    alignItems: 'center'
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#333'
  },
  totalLabel: {
    fontSize: 14,
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 1
  },
  totalAmount: {
    fontSize: 36,
    fontWeight: '900',
    color: '#007AFF',
    marginTop: 5
  },
  list: {
    padding: 20,
    paddingBottom: 50
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F0F0F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12
  },
  info: {
    flex: 1
  },
  catName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333'
  },
  count: {
    fontSize: 12,
    color: '#999'
  },
  amountContainer: {
    alignItems: 'flex-end'
  },
  amount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333'
  },
  percentage: {
    fontSize: 12,
    color: '#999'
  },
  // Estilos de la Barra
  progressBarBackground: {
    height: 8,
    backgroundColor: '#F0F0F0',
    borderRadius: 4,
    overflow: 'hidden' // Para que la barra interna no se salga de las curvas
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#007AFF', // Azul
    borderRadius: 4
  }
});